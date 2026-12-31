import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs';
import path from 'node:path';
import { ecpClient } from '../clients/ecpClient.js';
import { sharedFormService } from './sharedFormService.js';
import { buildMonthlySignoffText, distributeManpowerHours, stripHtmlToLines, } from '../utils/manpowerUtil.js';
const execFileAsync = promisify(execFile);
const PYTHON_GENERATOR_SCRIPT = `
import json, os, re, sys, zipfile
from xml.etree import ElementTree as ET
import openpyxl

spec = json.loads(sys.stdin.read())
template_xlsx = spec["template_xlsx"]
template_docx = spec["template_docx"]
out_xlsx = spec["out_xlsx"]
out_docx = spec["out_docx"]
os.makedirs(os.path.dirname(out_xlsx), exist_ok=True)

# 1. Update Excel manpower sheet (preserving all formulas & styles)
wb = openpyxl.load_workbook(template_xlsx, data_only=False)
ws = wb["信息人力試算表"]
ws["G1"] = int(spec["fill_date_num"])
ws["B5"] = spec["period_text"]
if spec.get("author_name"):
    ws["G3"] = spec["author_name"]
    ws["G5"] = spec["author_name"]
ws["B10"] = spec["pm_hours"]
ws["C11"] = spec["sa_hours"]
ws["D14"] = spec["pg_hours"]
wb.save(out_xlsx)

# 2. Update Word acceptance doc via XML template patching (preserving styles/fonts/borders)
def xml_escape(s):
    return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace('"', "&quot;")

def build_paragraphs(lines):
    parts = []
    for item in lines:
        kind = item["kind"]
        text = item["text"]
        if kind == "blank":
            parts.append('<w:p><w:pPr><w:spacing w:line="300" w:lineRule="auto"/><w:rPr><w:rFonts w:hint="eastAsia"/><w:lang w:eastAsia="zh-CN"/></w:rPr></w:pPr></w:p>')
        elif kind == "heading":
            parts.append('<w:p><w:pPr><w:spacing w:line="360" w:lineRule="auto"/><w:rPr><w:rFonts w:hint="eastAsia"/><w:b/><w:bCs/><w:lang w:eastAsia="zh-CN"/></w:rPr></w:pPr><w:r><w:rPr><w:rFonts w:hint="eastAsia"/><w:b/><w:bCs/><w:lang w:eastAsia="zh-CN"/></w:rPr><w:t>' + xml_escape(text) + '</w:t></w:r></w:p>')
        else:
            parts.append('<w:p><w:pPr><w:spacing w:line="320" w:lineRule="auto"/><w:rPr><w:rFonts w:hint="eastAsia"/><w:lang w:eastAsia="zh-CN"/></w:rPr></w:pPr><w:r><w:rPr><w:rFonts w:hint="eastAsia"/><w:lang w:eastAsia="zh-CN"/></w:rPr><w:t xml:space="preserve">' + xml_escape(text) + '</w:t></w:r></w:p>')
    return "".join(parts)

with zipfile.ZipFile(template_docx, "r") as zin:
    doc_xml = zin.read("word/document.xml").decode("utf-8")
    tbl_start = doc_xml.find("<w:tbl>")
    if tbl_start == -1:
        tbl_start = doc_xml.find("<w:tbl ")
    tbl_end = doc_xml.find("</w:tbl>", tbl_start) + len("</w:tbl>")
    tbl_xml = doc_xml[tbl_start:tbl_end]

    tr_positions = [m.start() for m in re.finditer(r"<w:tr[ >]", tbl_xml)]
    r1_start = tr_positions[1]
    r1_end = tbl_xml.find("</w:tr>", r1_start) + len("</w:tr>")
    r1_xml = tbl_xml[r1_start:r1_end]

    tc_matches = list(re.finditer(r"<w:tc>.*?</w:tc>", r1_xml, flags=re.DOTALL))
    c1_pr = re.search(r"<w:tcPr>.*?</w:tcPr>", tc_matches[1].group(0), flags=re.DOTALL).group(0)
    new_c1 = "<w:tc>" + c1_pr + build_paragraphs(spec["doc_lines"]) + "</w:tc>"

    c3_pr = re.search(r"<w:tcPr>.*?</w:tcPr>", tc_matches[3].group(0), flags=re.DOTALL).group(0)
    new_c3 = '<w:tc>' + c3_pr + '<w:p><w:pPr><w:rPr><w:rFonts w:ascii="DFKai-SB" w:eastAsia="DFKai-SB" w:hAnsi="DFKai-SB" w:hint="eastAsia"/></w:rPr></w:pPr><w:r><w:rPr><w:rFonts w:ascii="DFKai-SB" w:eastAsia="SimSun" w:hAnsi="DFKai-SB" w:hint="eastAsia"/><w:lang w:eastAsia="zh-CN"/></w:rPr><w:t>' + xml_escape(spec["accept_date_text"]) + '</w:t></w:r></w:p></w:tc>'

    new_r1 = r1_xml[:tc_matches[1].start()] + new_c1 + r1_xml[tc_matches[1].end():tc_matches[3].start()] + new_c3 + r1_xml[tc_matches[3].end():]
    new_tbl = tbl_xml[:r1_start] + new_r1 + tbl_xml[r1_end:]
    new_doc_xml = doc_xml[:tbl_start] + new_tbl + doc_xml[tbl_end:]

    # Replace month number in summary paragraph after </w:tbl>
    after = new_doc_xml[tbl_start + len(new_tbl):]
    new_after = re.sub(
        r"(<w:t[^>]*>說明：本專案</w:t>.*?)(?:<w:t[^>]*>\\d</w:t>.*?)+(<w:t[^>]*>月份需求开发</w:t>)",
        lambda m: m.group(1) + "<w:r><w:rPr><w:rFonts w:ascii=\\"DFKai-SB\\" w:eastAsia=\\"DFKai-SB\\" w:hAnsi=\\"DFKai-SB\\" w:hint=\\"eastAsia\\"/></w:rPr><w:t>" + str(spec["month_num"]) + "</w:t></w:r><w:r><w:rPr><w:rFonts w:ascii=\\"DFKai-SB\\" w:eastAsia=\\"DFKai-SB\\" w:hAnsi=\\"DFKai-SB\\" w:hint=\\"eastAsia\\"/></w:rPr>" + m.group(2),
        after,
        count=1,
        flags=re.DOTALL,
    )
    if new_after != after:
        new_doc_xml = new_doc_xml[:tbl_start + len(new_tbl)] + new_after

    ET.fromstring(new_doc_xml.encode("utf-8"))
    with zipfile.ZipFile(out_docx, "w", zipfile.ZIP_DEFLATED) as zout:
        for item in zin.infolist():
            if item.filename == "word/document.xml":
                zout.writestr(item, new_doc_xml.encode("utf-8"))
            else:
                zout.writestr(item, zin.read(item.filename))

print(json.dumps({"excel": out_xlsx, "docx": out_docx}))
`;
function lastDayOfMonth(year, month) {
    return new Date(year, month, 0).getDate();
}
export class MonthlyDocService {
    /**
     * Generate monthly manpower calculation Excel + acceptance Word doc from ECP tasks,
     * optionally create the monthly sign-off draft with Ecp.Document attachments and submit it.
     */
    async generateMonthlyDocs(input) {
        const [yearStr, monthStr] = input.month.split('-');
        const year = Number(yearStr);
        const monthNum = Number(monthStr);
        if (!year || !monthNum || monthNum < 1 || monthNum > 12) {
            throw new Error(`Invalid month format "${input.month}". Expected YYYY-MM.`);
        }
        const templateMonthNum = input.templateMonth ?? (monthNum === 1 ? 12 : monthNum - 1);
        const templateDir = path.join(input.baseDir, `${templateMonthNum}月`);
        if (!fs.existsSync(templateDir)) {
            throw new Error(`Template month directory not found: ${templateDir}`);
        }
        const files = fs.readdirSync(templateDir);
        const templateXlsxName = files.find((f) => f.endsWith('.xlsx') && !f.startsWith('~$'));
        const templateDocxName = files.find((f) => f.endsWith('.docx') && !f.startsWith('~$'));
        if (!templateXlsxName || !templateDocxName) {
            throw new Error(`Missing template .xlsx or .docx in ${templateDir}`);
        }
        // 1. Resolve project name if omitted
        let projectName = input.projectName || '';
        if (!projectName) {
            const projRes = await ecpClient.postAction('Ecp.Project.getListData');
            const proj = (projRes?.data?.records || []).find((p) => p.FId === input.projectId);
            projectName = String(proj?.FName || '项目');
        }
        // 2. Fetch tasks for the target project & month
        const taskRes = await ecpClient.postAction('Ecp.Task.getListData', {
            pageCode: 'Ecp.Project.TaskList',
            masterEntityId: input.projectId,
            relationId: '0e5fd255-91da-48b9-b4d3-7b415e4296fd',
            pageSize: 200,
        });
        const allTasks = Array.isArray(taskRes?.data?.records) ? taskRes.data.records : [];
        const monthToken = `${monthNum}月`;
        const monthTasks = allTasks.filter((t) => String(t.FName || '').includes(monthToken));
        const memberHours = [];
        const docLines = [];
        let taskHoursTotal = 0;
        for (const t of monthTasks) {
            const hours = Number(t.FHours || 0);
            taskHoursTotal += hours;
            const memberName = String(t['FUserId$'] || t.FName || '成员');
            const formRes = await ecpClient.postAction('Ecp.Task.getFormData', {
                pageCode: 'Ecp.Task.Form',
                entityId: t.FId,
            });
            const fd = typeof formRes?.editDataJson === 'string' ? JSON.parse(formRes.editDataJson) : (formRes?.editDataJson || {});
            const rawDesc = String(fd.FTaskDescription || '');
            const cleanLines = stripHtmlToLines(rawDesc);
            const isEmpty = cleanLines.length === 0 || (cleanLines.length === 1 && cleanLines[0] === '无');
            const includedInDoc = hours > 0 || !isEmpty;
            memberHours.push({ name: memberName, taskName: t.FName, hours, includedInDoc });
            if (!includedInDoc)
                continue;
            if (docLines.length > 0)
                docLines.push({ kind: 'blank', text: '' });
            docLines.push({ kind: 'heading', text: `【${memberName}】` });
            for (const line of cleanLines) {
                docLines.push({ kind: 'item', text: line });
            }
        }
        const totalHours = input.totalHoursOverride ?? taskHoursTotal;
        const distribution = distributeManpowerHours(totalHours, {
            pmHours: input.pmHours,
            saHours: input.saHours,
            pgHours: input.pgHours,
            monthNumber: monthNum,
        });
        // 3. Resolve author name
        let authorName = input.authorName;
        if (!authorName) {
            const profile = await ecpClient.getCurrentUserProfile();
            authorName = profile.userName ? profile.userName.split('(')[0].trim() : '';
        }
        const outputDir = path.join(input.baseDir, `${monthNum}月`);
        const outXlsx = path.join(outputDir, `${projectName}${monthNum}月份需求人力试算表V1.0.xlsx`);
        const outDocx = path.join(outputDir, `${projectName}${monthNum}月份需求验收单.docx`);
        const lastDay = lastDayOfMonth(year, monthNum);
        const pad = (n) => String(n).padStart(2, '0');
        const fillDateNum = `${year}${pad(monthNum)}${pad(lastDay)}`;
        const periodText = `${year}/${pad(monthNum)}/01-${year}/${pad(monthNum)}/${pad(lastDay)}`;
        const acceptDateText = `${year}/${pad(monthNum)}/${pad(lastDay)}`;
        const spec = {
            template_xlsx: path.join(templateDir, templateXlsxName),
            template_docx: path.join(templateDir, templateDocxName),
            out_xlsx: outXlsx,
            out_docx: outDocx,
            fill_date_num: fillDateNum,
            period_text: periodText,
            accept_date_text: acceptDateText,
            month_num: monthNum,
            author_name: authorName,
            pm_hours: distribution.pmHours,
            sa_hours: distribution.saHours,
            pg_hours: distribution.pgHours,
            doc_lines: docLines,
        };
        await new Promise((resolve, reject) => {
            const proc = spawn('python', ['-c', PYTHON_GENERATOR_SCRIPT], {
                env: { ...process.env, PYTHONIOENCODING: 'utf-8' },
            });
            let out = '';
            let err = '';
            proc.stdout.on('data', (d) => (out += d.toString()));
            proc.stderr.on('data', (d) => (err += d.toString()));
            proc.on('error', reject);
            proc.on('close', (code) => {
                if (code === 0)
                    resolve();
                else
                    reject(new Error(`Python doc generator failed (${code}): ${err || out}`));
            });
            proc.stdin.write(JSON.stringify(spec));
            proc.stdin.end();
        });
        // Optional Windows Excel COM recalculation for cached formula values
        if (process.platform === 'win32') {
            try {
                const ps = [
                    `$e = New-Object -ComObject Excel.Application`,
                    `$e.Visible = $false; $e.DisplayAlerts = $false`,
                    `$wb = $e.Workbooks.Open('${outXlsx.replace(/'/g, "''")}')`,
                    `$e.CalculateFull(); $wb.Save(); $wb.Close($false); $e.Quit()`,
                    `[System.Runtime.Interopservices.Marshal]::ReleaseComObject($wb) | Out-Null`,
                    `[System.Runtime.Interopservices.Marshal]::ReleaseComObject($e) | Out-Null`,
                ].join('; ');
                await execFileAsync('powershell', ['-NoProfile', '-Command', ps], { timeout: 20000 });
            }
            catch {
                // Non-fatal: Excel formulas are already written and will recalculate on open
            }
        }
        // 4. Optionally create & submit monthly sign-off with both documents uploaded as Ecp.Document
        let signoff;
        if (input.createSignoff) {
            const defaults = buildMonthlySignoffText(projectName, monthNum);
            const created = await sharedFormService.createSharedForm({
                formType: 'OTHER',
                subject: input.signoffSubject || defaults.subject,
                description: input.signoffDescription || defaults.description,
                attachments: [
                    { filePath: outXlsx, description: `${year}年${monthNum}月人力试算表` },
                    { filePath: outDocx, description: `${year}年${monthNum}月需求验收单` },
                ],
                submitImmediately: Boolean(input.submitSignoff),
            });
            signoff = {
                entityId: created.entityId,
                serialNumber: created.serialNumber,
                status: created.status,
                attachments: created.attachments,
                processId: created.processId,
            };
        }
        return {
            month: input.month,
            projectId: input.projectId,
            projectName,
            outputDir,
            excelPath: outXlsx,
            docxPath: outDocx,
            distribution,
            memberHours,
            signoff,
        };
    }
}
export const monthlyDocService = new MonthlyDocService();
//# sourceMappingURL=monthlyDocService.js.map
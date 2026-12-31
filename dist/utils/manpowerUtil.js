/**
 * Check if a number's integer units digit is <= limit.
 */
function unitDigit(n) {
    return Math.abs(Math.trunc(n)) % 10;
}
/**
 * Distribute total hours into PM / SA / PG following team conventions:
 * - PM defaults to 41~42h (for normal months) or 52h (for heavy/multi-team months >= 800h)
 * - Remaining hours split roughly 50/50 between SA and PG (SA >= PG)
 * - Every item's units digit is constrained to <= 5, and preferably <= 3
 */
export function distributeManpowerHours(totalHours, options = {}) {
    const total = Math.round(totalHours);
    if (!Number.isFinite(total) || total <= 0) {
        throw new Error(`Invalid total hours for distribution: ${totalHours}`);
    }
    // If caller explicitly provided all three values, validate sum and return directly
    if (options.pmHours !== undefined && options.saHours !== undefined && options.pgHours !== undefined) {
        const pm = options.pmHours;
        const sa = options.saHours;
        const pg = options.pgHours;
        if (Math.abs(pm + sa + pg - totalHours) > 0.001) {
            throw new Error(`PM(${pm}) + SA(${sa}) + PG(${pg}) must equal totalHours(${totalHours}).`);
        }
        return buildDistributionResult(pm, sa, pg);
    }
    // Base PM hours following 2026 historical pattern
    const defaultPm = total >= 800 ? 52 : (options.monthNumber && options.monthNumber % 2 === 1 ? 41 : 42);
    let pm = options.pmHours !== undefined ? Math.round(options.pmHours) : Math.min(defaultPm, Math.max(0, total - 2));
    const adjustPmForDigit = (targetPm, maxDigit) => {
        if (options.pmHours !== undefined)
            return targetPm;
        if (unitDigit(targetPm) <= maxDigit)
            return targetPm;
        for (let delta = 1; delta <= 5; delta++) {
            for (const cand of [targetPm + delta, targetPm - delta]) {
                if (cand >= 0 && cand <= total && unitDigit(cand) <= maxDigit)
                    return cand;
            }
        }
        return targetPm;
    };
    const findBalancedSaPg = (rem, maxDigit) => {
        const halfUp = Math.ceil(rem / 2);
        // Search near 50/50 split where SA >= PG, preferring smaller spread
        for (let diff = 0; diff <= Math.min(60, rem); diff++) {
            const sa = halfUp + Math.floor(diff / 2);
            const pg = rem - sa;
            if (sa < pg || pg < 0)
                continue;
            if (unitDigit(sa) <= maxDigit && unitDigit(pg) <= maxDigit) {
                return { sa, pg };
            }
        }
        return null;
    };
    // First try preferred constraint (all unit digits <= 3)
    let chosen = null;
    const pm3 = adjustPmForDigit(pm, 3);
    const split3 = findBalancedSaPg(total - pm3, 3);
    if (split3 && unitDigit(pm3) <= 3) {
        chosen = { pm: pm3, ...split3 };
    }
    // Try nudging PM slightly if allowed so all three stay <= 3
    if (!chosen && options.pmHours === undefined) {
        for (let delta = 1; delta <= 4; delta++) {
            for (const candPm of [pm + delta, pm - delta]) {
                if (candPm < 0 || candPm > total || unitDigit(candPm) > 3)
                    continue;
                const s = findBalancedSaPg(total - candPm, 3);
                if (s) {
                    chosen = { pm: candPm, ...s };
                    break;
                }
            }
            if (chosen)
                break;
        }
    }
    // Fallback to hard max constraint (all unit digits <= 5)
    if (!chosen) {
        const pm5 = adjustPmForDigit(pm, 5);
        const split5 = findBalancedSaPg(total - pm5, 5);
        if (split5) {
            chosen = { pm: pm5, ...split5 };
        }
    }
    // Absolute fallback if no small-digit split exists (e.g. tiny total)
    if (!chosen) {
        const rem = total - pm;
        const sa = Math.ceil(rem / 2);
        chosen = { pm, sa, pg: rem - sa };
    }
    return buildDistributionResult(chosen.pm, chosen.sa, chosen.pg);
}
function buildDistributionResult(pmHours, saHours, pgHours) {
    const pm = unitDigit(pmHours);
    const sa = unitDigit(saHours);
    const pg = unitDigit(pgHours);
    return {
        totalHours: Number((pmHours + saHours + pgHours).toFixed(2)),
        pmHours,
        saHours,
        pgHours,
        unitDigits: { pm, sa, pg },
        withinPreferredDigit: pm <= 3 && sa <= 3 && pg <= 3,
        withinMaxDigit: pm <= 5 && sa <= 5 && pg <= 5,
    };
}
/**
 * Strip HTML tags & decode common entities from ECP rich-text task descriptions into clean lines.
 */
export function stripHtmlToLines(raw) {
    if (!raw)
        return [];
    const entityMap = {
        '&nbsp;': ' ',
        '&amp;': '&',
        '&lt;': '<',
        '&gt;': '>',
        '&quot;': '"',
        '&#39;': "'",
        '&times;': '×',
        '&ldquo;': '“',
        '&rdquo;': '”',
        '&ndash;': '–',
        '&mdash;': '—',
    };
    let text = raw
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<\/(p|div|li|h[1-6]|tr)>/gi, '\n')
        .replace(/<li[^>]*>/gi, '- ')
        .replace(/<[^>]+>/g, '');
    for (const [ent, ch] of Object.entries(entityMap)) {
        text = text.split(ent).join(ch);
    }
    // Decode numeric entities
    text = text.replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)));
    return text
        .split(/\r?\n/)
        .map((line) => line.replace(/\s+/g, ' ').trim())
        .filter((line) => line.length > 0 && line !== '-');
}
/**
 * Build standard monthly sign-off subject & body matching historical ECP records.
 */
export function buildMonthlySignoffText(projectName, monthNumber) {
    return {
        subject: `${projectName}-${monthNumber}月待簽核文件`,
        description: `現將${projectName}，${monthNumber}月人力試算表 +${monthNumber}月需求验收單文件等待簽核文件放到簽呈附件中，以簽呈方式來跑簽核流程。\n\n請幫忙將流程加簽到老大，感謝。\n`,
    };
}
//# sourceMappingURL=manpowerUtil.js.map
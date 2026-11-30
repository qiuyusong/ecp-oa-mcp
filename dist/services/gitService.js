import { exec } from 'child_process';
import { promisify } from 'util';
import fs from 'fs';
import path from 'path';
import os from 'os';
import { config } from '../config/env.js';
const execAsync = promisify(exec);
export const FUZZY_DESCRIPTIONS = [
    '优化相关模块代码与异常处理逻辑',
    '调整相关业务逻辑并配合前端接口联调',
    '完善相关业务功能与参数校验处理',
    '日常模块重构维护与单元测试补充',
    '排查并修复异常日志及性能优化',
    '服务调用链路优化与数据一致性处理',
    '优化核心业务流转并修复潜在边界问题',
    '组件间通信解耦与接口调用规范治理',
];
export class GitService {
    /**
     * 智能解析可用项目仓库：
     * 1. 自定义传入参数
     * 2. GIT_PROJECTS 环境变量
     * 3. 本地 timereport-config.json 配置（兼容 Codex / Antigravity 专属配置）
     * 4. 当前工作目录兜底
     */
    resolveRepos(customRepos) {
        if (customRepos && customRepos.length > 0) {
            return customRepos;
        }
        if (config.git.projects && config.git.projects.length > 0) {
            return config.git.projects;
        }
        // 尝试从 timereport-config.json 读取已配置的项目映射
        const home = os.homedir();
        const candidatePaths = [
            process.env.TIMEREPORT_CONFIG,
            path.join(home, '.gemini', 'config', 'skills', 'ecp-timereport-autofill', 'config', 'timereport-config.json'),
            path.join(home, '.agents', 'skills', 'ecp-timereport-autofill', 'config', 'timereport-config.json'),
        ].filter(Boolean);
        for (const p of candidatePaths) {
            try {
                if (fs.existsSync(p)) {
                    const raw = fs.readFileSync(p, 'utf-8');
                    const parsed = JSON.parse(raw);
                    if (Array.isArray(parsed.projects) && parsed.projects.length > 0) {
                        return parsed.projects.map((proj) => ({
                            name: proj.name || path.basename(proj.path),
                            path: proj.path,
                        }));
                    }
                }
            }
            catch { }
        }
        return [{ name: 'current-workspace', path: process.cwd() }];
    }
    /**
     * 探测并解析最优分支（如 release 分支优先，其次 HEAD）
     */
    async resolveBranch(repoPath, preferredBranch = 'release') {
        try {
            await execAsync(`git -C "${repoPath}" rev-parse --verify ${preferredBranch}`);
            return preferredBranch;
        }
        catch { }
        try {
            await execAsync(`git -C "${repoPath}" rev-parse --verify origin/${preferredBranch}`);
            return `origin/${preferredBranch}`;
        }
        catch { }
        return 'HEAD';
    }
    /**
     * 扫描指定日期的 Git Commits
     */
    async getDailyCommits(dateStr, customRepos, preferredBranch = 'release') {
        const targetDate = dateStr || new Date().toISOString().split('T')[0];
        const since = `${targetDate} 00:00:00`;
        const until = `${targetDate} 23:59:59`;
        const repoList = this.resolveRepos(customRepos);
        const allCommits = [];
        for (const repo of repoList) {
            try {
                const branch = await this.resolveBranch(repo.path, preferredBranch);
                const cmd = `git -C "${repo.path}" log ${branch} --since="${since}" --until="${until}" --pretty=format:"%h|%an|%ad|%s" --date=iso`;
                const { stdout } = await execAsync(cmd);
                if (!stdout || !stdout.trim())
                    continue;
                const lines = stdout.trim().split('\n');
                for (const line of lines) {
                    const [hash, author, date, ...summaryParts] = line.split('|');
                    if (hash && summaryParts.length > 0) {
                        allCommits.push({
                            repoName: repo.name,
                            hash: hash.trim(),
                            author: author?.trim() || '',
                            date: date?.trim() || '',
                            summary: summaryParts.join('|').trim(),
                        });
                    }
                }
            }
            catch (err) {
                console.warn(`[GitService] Warning scanning repo ${repo.name} (${repo.path}): ${err.message}`);
            }
        }
        const uniqueRepos = Array.from(new Set(allCommits.map((c) => c.repoName)));
        const summaries = allCommits.map((c) => `[${c.repoName}] ${c.summary}`);
        const suggestedDescription = summaries.length > 0
            ? summaries.slice(0, 5).join('; ') + (summaries.length > 5 ? ` 等共 ${summaries.length} 项提交` : '')
            : '日常系统优化与功能开发联调';
        return {
            date: targetDate,
            totalCommits: allCommits.length,
            repos: uniqueRepos,
            commits: allCommits,
            suggestedDescription,
        };
    }
    /**
     * 扫描时间范围内的所有 Git Commits 并按日期分组
     */
    async getCommitsForRange(startDate, endDate, preferredBranch = 'release', customRepos) {
        const repoList = this.resolveRepos(customRepos);
        const commitsByDate = new Map();
        const since = `${startDate} 00:00:00`;
        const until = `${endDate} 23:59:59`;
        for (const repo of repoList) {
            try {
                const branch = await this.resolveBranch(repo.path, preferredBranch);
                const cmd = `git -C "${repo.path}" log ${branch} --since="${since}" --until="${until}" --pretty=format:"%h|%an|%ad|%s" --date=iso`;
                const { stdout } = await execAsync(cmd);
                if (!stdout || !stdout.trim())
                    continue;
                const lines = stdout.trim().split('\n');
                for (const line of lines) {
                    const [hash, author, dateStr, ...summaryParts] = line.split('|');
                    if (!hash || summaryParts.length === 0)
                        continue;
                    const day = dateStr.slice(0, 10);
                    if (!commitsByDate.has(day)) {
                        commitsByDate.set(day, []);
                    }
                    commitsByDate.get(day).push({
                        repoName: repo.name,
                        hash: hash.trim(),
                        author: author?.trim() || '',
                        date: dateStr?.trim() || '',
                        summary: summaryParts.join('|').trim(),
                    });
                }
            }
            catch (err) {
                console.warn(`[GitService] Warning scanning repo ${repo.name} in range: ${err.message}`);
            }
        }
        return commitsByDate;
    }
    /**
     * 邻近日期提交借用算法：
     * 当目标日期自身无 commit 时，向前后 nearbyDays 天查找同月且拥有 >= 2 笔 commit 的日期，
     * 借用其中尚未被使用的 commit 描述。
     */
    pickNearbyCommit(targetDate, commitsByDate, usedHashes, nearbyDays = 3) {
        const targetDt = new Date(targetDate);
        const targetMonth = targetDate.slice(0, 7);
        for (let offset = 1; offset <= nearbyDays; offset++) {
            for (const sign of [-1, 1]) {
                const d = new Date(targetDt);
                d.setDate(d.getDate() + sign * offset);
                const candidateDate = d.toISOString().split('T')[0];
                if (candidateDate.slice(0, 7) !== targetMonth)
                    continue;
                const candidates = commitsByDate.get(candidateDate) || [];
                if (candidates.length >= 2) {
                    for (const c of candidates) {
                        if (!usedHashes.has(c.hash)) {
                            return { commit: c, sourceDate: candidateDate };
                        }
                    }
                }
            }
        }
        return null;
    }
    /**
     * 兜底自然工程描述：依据日期哈希选择多样性话术，避免重复
     */
    getFuzzyDescription(dateStr, existingDescriptions) {
        const day = parseInt(dateStr.slice(8, 10), 10) || 1;
        const startIdx = (day - 1) % FUZZY_DESCRIPTIONS.length;
        for (let i = 0; i < FUZZY_DESCRIPTIONS.length; i++) {
            const candidate = FUZZY_DESCRIPTIONS[(startIdx + i) % FUZZY_DESCRIPTIONS.length];
            if (!existingDescriptions || !existingDescriptions.has(candidate)) {
                return candidate;
            }
        }
        return FUZZY_DESCRIPTIONS[startIdx];
    }
}
export const gitService = new GitService();
//# sourceMappingURL=gitService.js.map
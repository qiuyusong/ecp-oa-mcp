export interface GitCommitItem {
    repoName: string;
    hash: string;
    author: string;
    date: string;
    summary: string;
}
export interface DailyWorkSummary {
    date: string;
    totalCommits: number;
    repos: string[];
    commits: GitCommitItem[];
    suggestedDescription: string;
}
export declare const FUZZY_DESCRIPTIONS: string[];
export declare class GitService {
    /**
     * 智能解析可用项目仓库：
     * 1. 自定义传入参数
     * 2. GIT_PROJECTS 环境变量
     * 3. 本地 timereport-config.json 配置（兼容 Codex / Antigravity 专属配置）
     * 4. 当前工作目录兜底
     */
    resolveRepos(customRepos?: Array<{
        name: string;
        path: string;
    }>): Array<{
        name: string;
        path: string;
    }>;
    /**
     * 探测并解析最优分支（如 release 分支优先，其次 HEAD）
     */
    resolveBranch(repoPath: string, preferredBranch?: string): Promise<string>;
    /**
     * 扫描指定日期的 Git Commits
     */
    getDailyCommits(dateStr?: string, customRepos?: Array<{
        name: string;
        path: string;
    }>, preferredBranch?: string): Promise<DailyWorkSummary>;
    /**
     * 扫描时间范围内的所有 Git Commits 并按日期分组
     */
    getCommitsForRange(startDate: string, endDate: string, preferredBranch?: string, customRepos?: Array<{
        name: string;
        path: string;
    }>): Promise<Map<string, GitCommitItem[]>>;
    /**
     * 邻近日期提交借用算法：
     * 当目标日期自身无 commit 时，向前后 nearbyDays 天查找同月且拥有 >= 2 笔 commit 的日期，
     * 借用其中尚未被使用的 commit 描述。
     */
    pickNearbyCommit(targetDate: string, commitsByDate: Map<string, GitCommitItem[]>, usedHashes: Set<string>, nearbyDays?: number): {
        commit: GitCommitItem;
        sourceDate: string;
    } | null;
    /**
     * 兜底自然工程描述：依据日期哈希选择多样性话术，避免重复
     */
    getFuzzyDescription(dateStr: string, existingDescriptions?: Set<string>): string;
}
export declare const gitService: GitService;

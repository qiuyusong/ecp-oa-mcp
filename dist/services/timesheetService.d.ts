import { TimeReportDashboard, SubmitTimesheetInput, TeamMemberTimesheetSummary, UpdateTimesheetDetailInput, AutoFillTimesheetInput, BatchFillMonthlyTimesheetInput, BatchFillMonthlyTimesheetResult } from '../types/index.js';
export declare class TimesheetService {
    /**
     * Get timesheet dashboard for a specific date (today by default)
     */
    getDashboard(dateStr?: string): Promise<TimeReportDashboard>;
    /**
     * Submit timesheet entries
     */
    submitTimesheet(input: SubmitTimesheetInput): Promise<{
        success: boolean;
        message: string;
    }>;
    /**
     * Update an existing timesheet detail entry
     */
    updateDetail(input: UpdateTimesheetDetailInput): Promise<{
        success: boolean;
        message: string;
    }>;
    /**
     * Delete an existing timesheet detail entry
     */
    deleteDetail(trpDetailId: string, timeReportId?: string): Promise<{
        success: boolean;
        message: string;
    }>;
    /**
     * Automatically generate and submit timesheet from Git commits with leave deduction & nearby borrow support
     */
    autoFillFromGit(param?: string | AutoFillTimesheetInput, legacyTargetHours?: number, legacyRepos?: Array<{
        name: string;
        path: string;
    }>): Promise<{
        success: boolean;
        message: string;
        summary?: any;
    }>;
    /**
     * 【全月智能补工时】一键扫描指定月份工作日，支持 Git 提交、临近借用、休假扣减与模糊补齐
     */
    batchFillMonthlyTimesheet(input: BatchFillMonthlyTimesheetInput): Promise<BatchFillMonthlyTimesheetResult>;
    /**
     * Managerial: Get team members timesheet compliance summary
     */
    getTeamTimesheetSummary(dateStr?: string, departmentId?: string): Promise<{
        date: string;
        totalMembers: number;
        compliantCount: number;
        missingCount: number;
        members: TeamMemberTimesheetSummary[];
    }>;
    /**
     * Managerial: Remind missing or under-hours members
     */
    remindMembers(userIds: string[], message?: string): Promise<{
        success: boolean;
        remindedCount: number;
        message: string;
    }>;
}
export declare const timesheetService: TimesheetService;

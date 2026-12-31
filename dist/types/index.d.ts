export interface TimeReportDashboard {
    date: string;
    todayWorkHours: number;
    targetWorkHours: number;
    completionRate: number;
    isCompliant: boolean;
    tasks: TimeReportTaskItem[];
    details: TimeReportDetailItem[];
}
export interface TimeReportTaskItem {
    id: string;
    taskName: string;
    projectId?: string;
    projectName?: string;
    category?: string;
}
export interface TimeReportDetailItem {
    id: string;
    taskId: string;
    taskName: string;
    workHours: number;
    description?: string;
    createTime?: string;
    activityType?: string;
    activityDetail?: string;
}
export interface SubmitTimesheetInput {
    date: string;
    entries: Array<{
        taskId?: string;
        taskName?: string;
        hours: number;
        description: string;
        activityType?: string;
        activityDetail?: string;
    }>;
}
export interface AutoFillTimesheetInput {
    date?: string;
    targetHours?: number;
    activityType?: string;
    leaveHours?: number;
    leaveDetail?: string;
    borrowNearbyCommits?: boolean;
    repos?: Array<{
        name: string;
        path: string;
    }>;
}
export interface LeaveDaySpec {
    date: string;
    hours: number;
    detail?: string;
}
export interface BatchFillMonthlyTimesheetInput {
    month?: string;
    upToDate?: string;
    targetDailyHours?: number;
    activityType?: string;
    leaveDays?: LeaveDaySpec[];
    overwrite?: boolean;
    borrowNearbyCommits?: boolean;
    repos?: Array<{
        name: string;
        path: string;
    }>;
}
export interface BatchFillMonthlyTimesheetResult {
    month: string;
    totalWorkdays: number;
    submittedDays: number;
    skippedDays: number;
    totalHours: number;
    leaveDaysCount: number;
    details: Array<{
        date: string;
        status: 'SUBMITTED' | 'SKIPPED' | 'ERROR';
        hours: number;
        description: string;
        source: 'direct' | 'nearby' | 'fuzzy' | 'leave' | 'already_filled';
        error?: string;
    }>;
}
export interface TeamMemberTimesheetSummary {
    userId: string;
    userName: string;
    departmentId?: string;
    date: string;
    totalHours: number;
    isCompliant: boolean;
    details: Array<{
        taskId: string;
        taskName: string;
        hours: number;
        description?: string;
    }>;
}
export interface ProjectModel {
    id: string;
    name: string;
    code?: string;
    managerId: string;
    managerName?: string;
    status: 'ACTIVE' | 'DELAYED' | 'COMPLETED' | 'ARCHIVED';
    planStartDate?: string;
    planEndDate?: string;
    actualEndDate?: string;
    progressRate: number;
    budgetHours?: number;
    consumedHours?: number;
    description?: string;
}
export interface TaskModel {
    id: string;
    projectId: string;
    projectName?: string;
    name: string;
    assigneeId: string;
    assigneeName?: string;
    creatorId?: string;
    status: 'PENDING' | 'IN_PROGRESS' | 'FINISHED' | 'CLOSED';
    predictHours: number;
    actualHours: number;
    progress: number;
    planStartDate?: string;
    planEndDate?: string;
    finishDescription?: string;
    completedDate?: string;
}
export type ClockType = 'CHECK_IN' | 'CHECK_OUT';
export interface ClockStatus {
    date: string;
    isWorkday: boolean;
    shiftName: string;
    planCheckInTime: string;
    planCheckOutTime: string;
    hasCheckedIn: boolean;
    checkInTime?: string;
    hasCheckedOut: boolean;
    checkOutTime?: string;
    status: 'NORMAL' | 'LATE' | 'EARLY_LEAVE' | 'MISSING' | 'NOT_STARTED';
}
export interface ClockPunchResult {
    success: boolean;
    action: ClockType;
    punchTime: string;
    location?: string;
    message: string;
}
export interface TeamAttendanceDashboard {
    date: string;
    totalMembers: number;
    presentCount: number;
    lateCount: number;
    missingCount: number;
    leaveCount: number;
    members: Array<{
        userId: string;
        userName: string;
        status: 'PRESENT' | 'LATE' | 'MISSING' | 'LEAVE';
        checkInTime?: string;
        checkOutTime?: string;
        leaveType?: string;
    }>;
}
export interface UpdateTimesheetDetailInput {
    trpDetailId: string;
    taskId?: string;
    hours: number;
    description?: string;
    activityType?: string;
    date?: string;
}
export interface AnnouncementItem {
    id: string;
    title: string;
    content?: string;
    publishUser?: string;
    publishTime?: string;
    isRead?: boolean;
    isPinned?: boolean;
}
export type ApprovalCategory = 'CLOCK_REPAIR' | 'OVERTIME' | 'LEAVE' | 'TASK_FINISH' | 'PROJECT_DELAY' | 'GENERAL_WORKITEM';
export type ApprovalStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED';
export interface ApprovalItem {
    id: string;
    category: ApprovalCategory;
    categoryLabel: string;
    applicantId: string;
    applicantName: string;
    submitTime: string;
    status: ApprovalStatus;
    summary: string;
    details: Record<string, any>;
    verificationContext?: {
        suggestedAction: 'APPROVE' | 'REJECT' | 'NEEDS_REVIEW';
        reason: string;
        confidence: number;
        crossCheckData?: {
            timesheetHours?: number;
            gitCommitCount?: number;
            lastCommitTime?: string;
            projectProgress?: number;
        };
    };
}
export interface AuditActionInput {
    approvalId: string;
    action: 'APPROVE' | 'REJECT';
    comment?: string;
}
export type SharedFormType = 'OTHER' | 'OPPORTUNITY_PROJECT' | 'OPPORTUNITY_PROJECT_PURCHASE' | 'HR' | 'FINANCE';
export interface SharedFormDocumentItem {
    id: string;
    name: string;
    size: number;
    description?: string;
    uploadTime?: string;
    uploader?: string;
    status?: string;
}
export interface SharedFormItem {
    id: string;
    serialNumber?: string;
    name: string;
    subject?: string;
    description?: string;
    formType?: SharedFormType;
    formTypeLabel?: string;
    editId?: string;
    status?: string;
    statusLabel?: string;
    applicantId?: string;
    applicantName?: string;
    departmentId?: string;
    departmentName?: string;
    fillDate?: string;
    duty?: string;
    documents?: SharedFormDocumentItem[];
}
export interface CreateSharedFormInput {
    formType?: SharedFormType;
    subject: string;
    description: string;
    attachments?: Array<{
        filePath: string;
        description?: string;
    }>;
    extraFields?: Record<string, any>;
    submitImmediately?: boolean;
}
export interface ManpowerDistribution {
    totalHours: number;
    pmHours: number;
    saHours: number;
    pgHours: number;
    unitDigits: {
        pm: number;
        sa: number;
        pg: number;
    };
    withinPreferredDigit: boolean;
    withinMaxDigit: boolean;
}
export interface GenerateMonthlyDocsInput {
    projectId: string;
    projectName?: string;
    month: string;
    baseDir: string;
    templateMonth?: number;
    pmHours?: number;
    saHours?: number;
    pgHours?: number;
    totalHoursOverride?: number;
    customerName?: string;
    authorName?: string;
    createSignoff?: boolean;
    submitSignoff?: boolean;
    signoffSubject?: string;
    signoffDescription?: string;
}
export interface GenerateMonthlyDocsResult {
    month: string;
    projectId: string;
    projectName: string;
    outputDir: string;
    excelPath: string;
    docxPath: string;
    distribution: ManpowerDistribution;
    memberHours: Array<{
        name: string;
        taskName: string;
        hours: number;
        includedInDoc: boolean;
    }>;
    signoff?: {
        entityId: string;
        serialNumber: string;
        status: string;
        attachments: Array<{
            id: string;
            fileName: string;
            size: number;
        }>;
        processId?: string;
    };
}

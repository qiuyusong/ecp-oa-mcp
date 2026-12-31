import { TaskModel } from '../types/index.js';
export declare class TaskService {
    /**
     * Create a task (assign to oneself or a team member)
     */
    createTask(input: {
        projectId: string;
        taskName: string;
        assigneeId?: string;
        predictHours: number;
        planStartDate?: string;
        planEndDate: string;
        description?: string;
    }): Promise<{
        success: boolean;
        taskId: string;
        message: string;
    }>;
    /**
     * Personal: Update progress or submit completion for personal task
     */
    updateMyTask(input: {
        taskId: string;
        progress: number;
        actualHours?: number;
        finishDescription?: string;
        isFinished?: boolean;
    }): Promise<{
        success: boolean;
        message: string;
    }>;
    /**
     * Fetch full task form fields (including FTaskDescription, FStatus, FHours, FProgress).
     */
    getTaskDetail(taskId: string): Promise<{
        id: string;
        name: string;
        status: string;
        statusLabel: string;
        progress: number;
        predictHours: number;
        actualHours: number;
        planStartDate?: string;
        planEndDate?: string;
        description: string;
        finishDescription: string;
    }>;
    /**
     * Close / submit task completion workflow (with optional description update & precondition check).
     */
    closeTask(input: {
        taskId: string;
        taskDescription?: string;
        finishDescription?: string;
        completedDate?: string;
    }): Promise<{
        success: boolean;
        taskId: string;
        processId?: string;
        status: string;
        message: string;
    }>;
    /**
     * Personal: List my tasks
     */
    listMyTasks(status?: 'PENDING' | 'IN_PROGRESS' | 'FINISHED' | 'CLOSED'): Promise<TaskModel[]>;
    /**
     * Managerial: List all tasks under team or managed projects
     */
    listTeamTasks(filter?: {
        projectId?: string;
        assigneeId?: string;
        isOverdue?: boolean;
    }): Promise<TaskModel[]>;
    private listTasks;
    /**
     * Managerial: Audit / Accept task completion
     */
    auditTaskFinish(taskId: string, approve: boolean, comment?: string): Promise<{
        success: boolean;
        message: string;
    }>;
}
export declare const taskService: TaskService;

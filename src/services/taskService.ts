import { ecpClient } from '../clients/ecpClient.js';
import { TaskModel } from '../types/index.js';

export class TaskService {
  /**
   * Create a task (assign to oneself or a team member)
   */
  public async createTask(input: {
    projectId: string;
    taskName: string;
    assigneeId?: string; // If omitted, assigns to current user
    predictHours: number;
    planStartDate?: string;
    planEndDate: string;
    description?: string;
  }): Promise<{ success: boolean; taskId: string; message: string }> {
    const currentUserId = await ecpClient.getEmployeeId();
    const assigneeId = input.assigneeId || currentUserId;
    const isSelf = assigneeId === currentUserId;

    const res = await ecpClient.postAction<any>('Ecp.Task.save', {
      data: [
        {
          FProjectId: input.projectId,
          FName: input.taskName,
          FUserId: assigneeId,
          FPredictHour: input.predictHours,
          FPredictStartDate: input.planStartDate,
          FPredictEndDate: input.planEndDate,
          FTaskDescription: input.description,
        },
      ],
    });
    const taskId = res?.entityIds?.[0] || res?.entityId || res?.id || res?.data?.entityId || res?.data?.id;
    if (!taskId) throw new Error('ECP Task save Action returned no task ID.');
    return {
      success: true,
      taskId,
      message: `任务「${input.taskName}」已创建并指派给${isSelf ? '当前用户' : `成员 ${assigneeId}`}。`,
    };
  }

  /**
   * Personal: Update progress or submit completion for personal task
   */
  public async updateMyTask(input: {
    taskId: string;
    progress: number; // 0 - 100
    actualHours?: number;
    finishDescription?: string;
    isFinished?: boolean;
  }): Promise<{ success: boolean; message: string }> {
    if (input.isFinished) {
      const check = await ecpClient.postAction<any>('Ecp.Task.doFinishCheck', { taskId: input.taskId });
      if (check?.allFinished === false) throw new Error('Task cannot be submitted for completion until all collaborators finish.');
      const now = new Date();
      const pad = (n: number) => String(n).padStart(2, '0');
      const completedDate = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}`;
      const res = await ecpClient.postAction<any>('Ecp.Task.submit', {
        entityIds: [input.taskId],
        data: {
          FFinishDescription: input.finishDescription,
          FCompletedDate: completedDate,
        },
        workflowCode: 'Ecp.Task.FinishAudit',
      });
      return {
        success: true,
        message: `任务已提交完结验收。${res?.entityIds?.[0] ? `任务 ID：${res.entityIds[0]}` : ''}`,
      };
    }

    // Updating in-progress progress and description directly
    const updateData: Record<string, any> = {
      FId: input.taskId,
      FProgress: input.progress,
    };
    if (input.finishDescription) updateData.FTaskDescription = input.finishDescription;
    if (input.actualHours) updateData.FHours = input.actualHours;

    await ecpClient.postAction('Ecp.Task.save', {
      data: [updateData],
    });
    return {
      success: true,
      message: `任务 ${input.taskId} 进度已更新为 ${input.progress}%。`,
    };
  }

  /**
   * Fetch full task form fields (including FTaskDescription, FStatus, FHours, FProgress).
   */
  public async getTaskDetail(taskId: string): Promise<{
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
  }> {
    const res = await ecpClient.postAction<any>('Ecp.Task.getFormData', {
      pageCode: 'Ecp.Task.Form',
      entityId: taskId,
    });
    const d = typeof res?.editDataJson === 'string' ? JSON.parse(res.editDataJson) : (res?.editDataJson || {});
    return {
      id: d.FId || taskId,
      name: d.FName || '',
      status: d.FStatus || '',
      statusLabel: d['FStatus$'] || d.FStatus || '',
      progress: Number(d.FProgress || 0),
      predictHours: Number(d.FPredictHour || 0),
      actualHours: Number(d.FHours || 0),
      planStartDate: d.FPredictStartDate,
      planEndDate: d.FPredictEndDate,
      description: d.FTaskDescription || '',
      finishDescription: d.FFinishDescription || '',
    };
  }

  /**
   * Close / submit task completion workflow (with optional description update & precondition check).
   */
  public async closeTask(input: {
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
  }> {
    if (input.taskDescription !== undefined) {
      await ecpClient.postAction('Ecp.Task.save', {
        data: [{ FId: input.taskId, FTaskDescription: input.taskDescription }],
      });
    }
    const detail = await this.getTaskDetail(input.taskId);
    const check = await ecpClient.postAction<any>('Ecp.Task.doFinishCheck', {
      taskId: input.taskId,
      unitCode: 'Ecp.Task',
      ...(detail.planEndDate ? { predictEndDate: detail.planEndDate } : {}),
    });
    if (check?.allFinished === false) {
      throw new Error('Task cannot be closed until all collaborators finish.');
    }
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    const completedDate = input.completedDate || `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}`;
    const finishDesc = input.finishDescription ?? input.taskDescription ?? detail.description;

    const submitRes = await ecpClient.postAction<any>('Ecp.Task.submit', {
      entityIds: [input.taskId],
      data: {
        FCompletedDate: completedDate,
        FFinishDescription: finishDesc,
        ...(input.taskDescription !== undefined ? { FTaskDescription: input.taskDescription } : {}),
      },
      workflowCode: 'Ecp.Task.FinishAudit',
    });
    const after = await this.getTaskDetail(input.taskId);
    return {
      success: true,
      taskId: input.taskId,
      processId: submitRes?.processIds?.[0],
      status: after.statusLabel || after.status,
      message: `任务「${after.name || input.taskId}」已提交关闭审核，当前状态：${after.statusLabel || after.status}。`,
    };
  }

  /**
   * Personal: List my tasks
   */
  public async listMyTasks(status?: 'PENDING' | 'IN_PROGRESS' | 'FINISHED' | 'CLOSED'): Promise<TaskModel[]> {
    const userId = await ecpClient.getEmployeeId();
    return this.listTasks('Ecp.Task.getListData', userId, status);
  }

  /**
   * Managerial: List all tasks under team or managed projects
   */
  public async listTeamTasks(filter?: {
    projectId?: string;
    assigneeId?: string;
    isOverdue?: boolean;
  }): Promise<TaskModel[]> {
    let result = await this.listTasks('Ecp.Task.getListData');
    if (filter?.projectId) result = result.filter((t) => t.projectId === filter.projectId);
    if (filter?.assigneeId) result = result.filter((t) => t.assigneeId === filter.assigneeId);
    if (filter?.isOverdue) {
      const today = new Date().toISOString().slice(0, 10);
      result = result.filter((task) => Boolean(task.planEndDate && task.planEndDate < today));
    }
    return result;
  }

  private async listTasks(
    action: string,
    userId?: string,
    requestedStatus?: 'PENDING' | 'IN_PROGRESS' | 'FINISHED' | 'CLOSED'
  ): Promise<TaskModel[]> {
    const res = await ecpClient.postAction<any>(action);
    const records = res?.data?.records;
    if (!Array.isArray(records)) throw new Error('ECP Task Action response has no data.records array.');
    return records
      .filter((record: any) => !userId || record.FUserId === userId)
      .map((record: any): TaskModel => {
        const rawStatus = String(record.FStatus || '').toLowerCase();
        const normalizedStatus: TaskModel['status'] = /finish|audit/.test(rawStatus)
          ? 'FINISHED'
          : /discard|cancel/.test(rawStatus)
          ? 'CLOSED'
          : /new|assign|unassigned/.test(rawStatus)
          ? 'PENDING'
          : 'IN_PROGRESS';
        return {
          id: record.FId,
          projectId: record.FProjectId,
          projectName: record['FProjectId$'],
          name: record.FName,
          assigneeId: record.FUserId,
          assigneeName: record['FUserId$'],
          status: normalizedStatus,
          predictHours: Number(record.FPredictHour || 0),
          actualHours: Number(record.FHours || 0),
          progress: Number(record.FProgress || 0),
          planStartDate: record.FPredictStartDate?.slice?.(0, 10) || record.FTaskStartDate?.slice?.(0, 10),
          planEndDate: record.FPredictEndDate?.slice?.(0, 10) || record.FTaskEndDate?.slice?.(0, 10),
          finishDescription: record.FFinishDescription,
          completedDate: record.FCompletedDate?.slice?.(0, 10),
        };
      })
      .filter((task: TaskModel) => !requestedStatus || task.status === requestedStatus);
  }

  /**
   * Managerial: Audit / Accept task completion
   */
  public async auditTaskFinish(
    taskId: string,
    approve: boolean,
    comment?: string
  ): Promise<{ success: boolean; message: string }> {
    const workItemRes = await ecpClient.postAction<any>('Ecp.Task.getworkItemId', { entityId: taskId });
    const workItemId = workItemRes?.workItemId || workItemRes?.data?.workItemId;
    if (!workItemId) {
      throw new Error(`未找到任务 ${taskId} 对应的审批工作项，任务可能未提交完结审批或已结项。`);
    }

    const result = approve ? 'pass' : 'reject';
    const auditComment = comment || (approve ? '任务完结验收通过' : '任务验收驳回，需继续完善');

    await ecpClient.postAction('Wf.WorkItem.finish', {
      workItemId,
      result,
      comment: auditComment,
    });

    return {
      success: true,
      message: `任务 ${taskId} 完结验收已${approve ? '通过并归档' : '驳回修改'}。`,
    };
  }
}

export const taskService = new TaskService();

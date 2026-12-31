import assert from 'node:assert/strict';
import test from 'node:test';
import { ecpClient } from '../src/clients/ecpClient.js';
import { ProjectService } from '../src/services/projectService.js';
import { TaskService } from '../src/services/taskService.js';
import { TimesheetService } from '../src/services/timesheetService.js';
import { ApprovalService } from '../src/services/approvalService.js';
import { AnnouncementService } from '../src/services/announcementService.js';
import { SharedFormService, SHARED_FORM_EDIT_IDS, SHARED_FORM_UNIT_ID } from '../src/services/sharedFormService.js';
import { distributeManpowerHours, stripHtmlToLines, buildMonthlySignoffText } from '../src/utils/manpowerUtil.js';

async function withEcpMocks<T>(
  mocks: {
    getUserId?: () => Promise<string>;
    getEmployeeId?: () => Promise<string>;
    postAction: (action: string, payload?: Record<string, any>) => Promise<any>;
  },
  run: () => Promise<T>
): Promise<T> {
  const client = ecpClient as any;
  const originalGetUserId = client.getUserId;
  const originalGetEmployeeId = client.getEmployeeId;
  const originalPostAction = client.postAction;
  client.getUserId = mocks.getUserId || (async () => 'user-1');
  client.getEmployeeId = mocks.getEmployeeId || mocks.getUserId || (async () => 'emp-1');
  client.postAction = mocks.postAction;
  try {
    return await run();
  } finally {
    client.getUserId = originalGetUserId;
    client.getEmployeeId = originalGetEmployeeId;
    client.postAction = originalPostAction;
  }
}

test('project health scopes task and milestone list Actions to the selected project', async () => {
  const requests: Array<{ action: string; payload: Record<string, any> }> = [];
  const projectId = 'project-1';
  const service = new ProjectService();

  await withEcpMocks({
    postAction: async (action, payload = {}) => {
      requests.push({ action, payload });
      if (action === 'Ecp.Project.getListData') {
        return { data: { records: [{ FId: projectId, FName: 'Project', FSerialNumber: 'PRJ-001', FUserId: 'user-1', FPlanHours: 40 }] } };
      }
      if (action === 'Ecp.Task.getListData') return { data: { records: [] } };
      if (action === 'Ecp.ProjectMilestone.getListData') return { data: { records: [] } };
      throw new Error(`Unexpected Action ${action}`);
    },
  }, async () => service.getProjectHealth(projectId));

  assert.deepEqual(requests.find((request) => request.action === 'Ecp.Task.getListData')?.payload, {
    pageCode: 'Ecp.Project.TaskList',
    masterEntityId: projectId,
    relationId: '0e5fd255-91da-48b9-b4d3-7b415e4296fd',
  });
  assert.deepEqual(requests.find((request) => request.action === 'Ecp.ProjectMilestone.getListData')?.payload, {
    pageCode: 'Ecp.Project.ProjectMilestoneList',
    masterEntityId: projectId,
    relationId: '404e7275-bd6b-4ac1-a202-79e3db5e1a32',
  });
  const listedProject = await withEcpMocks({
    postAction: async () => ({
      data: { records: [{ FId: projectId, FName: 'Project', FSerialNumber: 'PRJ-001', FUserId: 'user-1' }] },
    }),
  }, async () => service.listMyManagedProjects());
  assert.equal(listedProject[0].code, 'PRJ-001');
});

test('project creation resolves and submits the required default project method', async () => {
  const requests: Array<{ action: string; payload: Record<string, any> }> = [];
  const service = new ProjectService();

  const result = await withEcpMocks({
    postAction: async (action, payload = {}) => {
      requests.push({ action, payload });
      if (action === 'Ecp.ProjectMethod.getListData') {
        return { data: { records: [{ FId: 'method-default', FIsDefault: 1 }] } };
      }
      if (action === 'Ecp.Project.save') return { entityId: 'created-project' };
      throw new Error(`Unexpected Action ${action}`);
    },
  }, async () => service.createProject({
    name: 'New project',
    planStartDate: '2026-11-04',
    planEndDate: '2026-12-04',
  }));

  assert.equal(result.projectId, 'created-project');
  assert.deepEqual(requests.map(({ action }) => action), ['Ecp.ProjectMethod.getListData', 'Ecp.Project.save']);
  assert.ok(Array.isArray(requests[1].payload.data));
  assert.equal(requests[1].payload.data[0].FProjectMethodId, 'method-default');
  assert.equal(requests[1].payload.data[0].FPlanHours, 0);
});

test('task creation sends the task description field used by AIPower', async () => {
  let savePayload: Record<string, any> | undefined;
  const service = new TaskService();

  await withEcpMocks({
    postAction: async (action, payload = {}) => {
      assert.equal(action, 'Ecp.Task.save');
      savePayload = payload;
      return { entityId: 'created-task' };
    },
  }, async () => service.createTask({
    projectId: 'project-1',
    taskName: 'Task',
    predictHours: 4,
    planEndDate: '2026-11-10',
    description: 'Detailed requirements',
  }));

  assert.ok(Array.isArray(savePayload?.data));
  assert.equal(savePayload?.data[0].FTaskDescription, 'Detailed requirements');
});

test('team task overdue filter excludes tasks whose planned end date has passed', async () => {
  const service = new TaskService();

  const tasks = await withEcpMocks({
    postAction: async () => ({
      data: {
        records: [
          { FId: 'late', FName: 'Late task', FStatus: 'Executing', FPredictEndDate: '2020-01-01' },
          { FId: 'future', FName: 'Future task', FStatus: 'Executing', FPredictEndDate: '2999-01-01' },
        ],
      },
    }),
  }, async () => service.listTeamTasks({ isOverdue: true }));

  assert.deepEqual(tasks.map((task) => task.id), ['late']);
});

test('timesheet dashboard maps the Action WorkDescription field', async () => {
  const service = new TimesheetService();

  const dashboard = await withEcpMocks({
    postAction: async (action) => action === 'Ecp.TimeReport.getAllRelevantObjs'
      ? { taskItems: [{ text: 'Task', value: 'task-1' }] }
      : { datas: [{ FId: 'detail-1', FTaskId: 'task-1', FTaskName: 'Task', FWorkTime: 2, FWorkDescription: 'Implemented feature' }] },
  }, async () => service.getDashboard('2026-11-04'));

  assert.equal(dashboard.details[0].description, 'Implemented feature');
});

test('timesheet date ordering is checked only during the preflight Action', async () => {
  const requests: Array<{ action: string; payload: Record<string, any> }> = [];
  const service = new TimesheetService();

  await withEcpMocks({
    postAction: async (action, payload = {}) => {
      requests.push({ action, payload });
      if (action === 'Ecp.TimeReport.getActivityTypeItem') return { typeItems: [{ value: 'development', text: '研发' }] };
      if (action === 'Ecp.TimeReport.getAllRelevantObjs') return { taskItems: [] };
      if (action === 'Ecp.TimeReport.getAllDetailDatas') return { datas: [] };
      if (action === 'Ecp.TimeReport.getCurProgress') return { progress: 35 };
      if (action === 'Ecp.TimeReport.addMainUnitEntity') {
        return payload.couldSave === 0
          ? { whatTime: -1, mainEntity: 0 }
          : { state: 'ok', entityIds: ['report-1'] };
      }
      if (action === 'Ecp.TimeReport.addDetails') return { state: 'ok' };
      throw new Error(`Unexpected Action ${action}`);
    },
  }, async () => service.submitTimesheet({
    date: '2026-11-03',
    entries: [{ taskId: 'task-1', hours: 2, description: 'Work', activityType: '研发' }],
  }));

  const mainRequests = requests.filter(({ action }) => action === 'Ecp.TimeReport.addMainUnitEntity');
  assert.equal(mainRequests[0].payload.getLastRecordByuser, 1);
  assert.equal(mainRequests[0].payload.couldSave, 0);
  assert.equal(mainRequests[1].payload.getLastRecordByuser, undefined);
  assert.equal(mainRequests[1].payload.couldSave, 1);
  assert.equal(mainRequests[1].payload.actualWorkvalue, 0);
  const details = requests.find(({ action }) => action === 'Ecp.TimeReport.addDetails')?.payload;
  assert.equal(details?.jsonData[0].progress, 35);
  assert.equal(details?.allDetails[0].progress, 35);
});

test('timesheet submission rejects rows that violate the page required fields and hour limits', async (t) => {
  const invalidInputs = [
    { name: 'no entries', entries: [] },
    { name: 'missing activity type', entries: [{ taskId: 'task-1', hours: 1, description: 'Work' }] },
    { name: 'unknown activity type', entries: [{ taskId: 'task-1', hours: 1, description: 'Work', activityType: 'invalid' }] },
    { name: 'missing hours', entries: [{ taskId: 'task-1', hours: Number.NaN, description: 'Work', activityType: '研发' }] },
    { name: 'zero hours', entries: [{ taskId: 'task-1', hours: 0, description: 'Work', activityType: '研发' }] },
    { name: 'negative hours', entries: [{ taskId: 'task-1', hours: -1, description: 'Work', activityType: '研发' }] },
    { name: 'more than 24 hours', entries: [{ taskId: 'task-1', hours: 24.1, description: 'Work', activityType: '研发' }] },
  ];

  for (const input of invalidInputs) {
    await t.test(input.name, async () => {
      let mainActionCalled = false;
      const service = new TimesheetService();
      await withEcpMocks({
        postAction: async (action) => {
          if (action === 'Ecp.TimeReport.getActivityTypeItem') return { typeItems: [{ value: 'development', text: '研发' }] };
          if (action === 'Ecp.TimeReport.getAllRelevantObjs') return { taskItems: [] };
          if (action === 'Ecp.TimeReport.getAllDetailDatas') return { datas: [] };
          if (action === 'Ecp.TimeReport.addMainUnitEntity') mainActionCalled = true;
          throw new Error(`Unexpected Action ${action}`);
        },
      }, async () => assert.rejects(
        service.submitTimesheet({ date: '2026-11-04', entries: input.entries as any }),
        /detail|activity type|work hours|24/i,
      ));
      assert.equal(mainActionCalled, false);
    });
  }
});

test('approval service queries Quicksilver WorkItem homepage todo items and finishes approval', async () => {
  const approvalService = new ApprovalService();
  const requests: Array<{ action: string; payload?: any }> = [];

  const items = await withEcpMocks({
    postAction: async (action, payload) => {
      requests.push({ action, payload });
      if (action === 'Wf.WorkItem.getHomepageTodoListData') {
        return {
          totalSize: 1,
          data: [
            {
              FId: 'workitem-101',
              FName: '任务完结验收: 登录接口重构',
              FProcessId: 'proc-1',
              'FProcessId$': '任务完结流程',
              FSubmitUserId: 'user-2',
              'FSubmitUserId$': '张三',
              FStartTime: '2026-11-05 10:00:00',
            },
          ],
        };
      }
      if (action === 'Wf.WorkItem.finish') {
        return { success: true };
      }
      throw new Error(`Unexpected Action ${action}`);
    },
  }, async () => {
    const list = await approvalService.listPendingApprovals();
    await approvalService.auditAction({ approvalId: 'workitem-101', action: 'APPROVE', comment: '验收通过' });
    return list;
  });

  assert.equal(items.length, 1);
  assert.equal(items[0].id, 'workitem-101');
  assert.equal(items[0].category, 'TASK_FINISH');
  assert.equal(items[0].applicantName, '张三');

  const finishReq = requests.find((r) => r.action === 'Wf.WorkItem.finish');
  assert.deepEqual(finishReq?.payload, {
    workItemId: 'workitem-101',
    result: 'pass',
    comment: '验收通过',
  });
});

test('task finish audit looks up work item from Ecp.Task and finishes it in workflow engine', async () => {
  const taskService = new TaskService();
  const requests: Array<{ action: string; payload?: any }> = [];

  const res = await withEcpMocks({
    postAction: async (action, payload) => {
      requests.push({ action, payload });
      if (action === 'Ecp.Task.getworkItemId') {
        return { workItemId: 'workitem-202' };
      }
      if (action === 'Wf.WorkItem.finish') {
        return { success: true };
      }
      throw new Error(`Unexpected Action ${action}`);
    },
  }, async () => taskService.auditTaskFinish('task-abc', true, '验收通过'));

  assert.equal(res.success, true);
  assert.deepEqual(requests[0], { action: 'Ecp.Task.getworkItemId', payload: { entityId: 'task-abc' } });
  assert.deepEqual(requests[1], {
    action: 'Wf.WorkItem.finish',
    payload: {
      workItemId: 'workitem-202',
      result: 'pass',
      comment: '验收通过',
    },
  });
});

test('timesheet service supports updating and deleting individual detail rows', async () => {
  const timesheetService = new TimesheetService();
  const requests: Array<{ action: string; payload?: any }> = [];

  await withEcpMocks({
    postAction: async (action, payload) => {
      requests.push({ action, payload });
      if (action === 'Ecp.TimeReport.updateTimeReportDetail') {
        return { isSuccess: true };
      }
      if (action === 'Ecp.TimeReport.doDeleteForMecp') {
        return { isSuccess: true };
      }
      throw new Error(`Unexpected Action ${action}`);
    },
  }, async () => {
    await timesheetService.updateDetail({
      trpDetailId: 'detail-1',
      taskId: 'task-1',
      hours: 4.5,
      description: '修改后的研发描述',
      activityType: '研发',
      date: '2026-11-05',
    });
    await timesheetService.deleteDetail('detail-2', 'header-1');
  });

  assert.equal(requests[0].action, 'Ecp.TimeReport.updateTimeReportDetail');
  assert.equal(requests[0].payload.trpDetail, 'detail-1');
  assert.equal(requests[0].payload.workHours, 4.5);

  assert.equal(requests[1].action, 'Ecp.TimeReport.doDeleteForMecp');
  assert.equal(requests[1].payload.trpDetailId, 'detail-2');
  assert.equal(requests[1].payload.timeReportId, 'header-1');
});

test('announcement service lists and publishes enterprise proclamations', async () => {
  const announcementService = new AnnouncementService();
  const requests: Array<{ action: string; payload?: any }> = [];

  const list = await withEcpMocks({
    postAction: async (action, payload) => {
      requests.push({ action, payload });
      if (action === 'Ecp.Proclamation.getListData') {
        return {
          data: {
            records: [
              {
                FId: 'ann-1',
                FName: '国庆放假通知',
                FContent: '放假安排说明...',
                'FUserId$': 'HR',
                FPublishDate: '2026-09-30 09:00:00',
              },
            ],
          },
        };
      }
      if (action === 'Ecp.Proclamation.save') {
        return { entityId: 'ann-2' };
      }
      throw new Error(`Unexpected Action ${action}`);
    },
  }, async () => {
    const records = await announcementService.listAnnouncements();
    await announcementService.publishAnnouncement('项目发版通知', '请各模块负责人完成集成验证');
    return records;
  });

  assert.equal(list.length, 1);
  assert.equal(list[0].title, '国庆放假通知');
  assert.equal(requests[1].action, 'Ecp.Proclamation.save');
  assert.ok(Array.isArray(requests[1].payload.data));
  assert.equal(requests[1].payload.data[0].FName, '项目发版通知');
});

test('workday utility correctly identifies 2026 Chinese workdays, holidays and makeup days', async () => {
  const { isWorkday, getMonthWorkdays } = await import('../src/utils/workdayUtil.js');

  // Normal workdays and weekends
  assert.equal(isWorkday('2026-11-02'), true); // Monday
  assert.equal(isWorkday('2026-11-07'), false); // Saturday
  assert.equal(isWorkday('2026-11-08'), false); // Sunday

  // 2026 National Day holiday and makeup day
  assert.equal(isWorkday('2026-10-01'), false); // National Day holiday
  assert.equal(isWorkday('2026-10-10'), true); // Saturday makeup workday

  // November 2026 has 21 workdays
  const novWorkdays = getMonthWorkdays('2026-11');
  assert.equal(novWorkdays.length, 21);
  assert.equal(novWorkdays[0], '2026-11-02');
  assert.equal(novWorkdays[novWorkdays.length - 1], '2026-11-30');

  // 2027 Chinese holidays and makeup workdays (国办发明电〔2026〕10号)
  assert.equal(isWorkday('2027-01-01'), false); // 元旦 (Fri)
  assert.equal(isWorkday('2027-01-31'), true);  // 春节调休 (Sun)
  assert.equal(isWorkday('2027-02-05'), false); // 除夕 (Fri)
  assert.equal(isWorkday('2027-02-14'), true);  // 春节调休 (Sun)
  assert.equal(isWorkday('2027-04-05'), false); // 清明 (Mon)
  assert.equal(isWorkday('2027-05-05'), false); // 劳动节 (Wed)
  assert.equal(isWorkday('2027-05-08'), true);  // 劳动节调休 (Sat)
  assert.equal(isWorkday('2027-06-09'), false); // 端午 (Wed)
  assert.equal(isWorkday('2027-09-15'), false); // 中秋 (Wed)
  assert.equal(isWorkday('2027-09-26'), true);  // 国庆调休 (Sun)
  assert.equal(isWorkday('2027-10-07'), false); // 国庆 (Thu)
  assert.equal(isWorkday('2027-10-09'), true);  // 国庆调休 (Sat)
});

test('autoFillFromGit supports leave hours deduction and empty taskId for leave entry', async () => {
  const timesheetService = new TimesheetService();
  const requests: Array<{ action: string; payload?: any }> = [];

  await withEcpMocks({
    postAction: async (action, payload) => {
      requests.push({ action, payload });
      if (action === 'Ecp.TimeReport.getAllRelevantObjs') {
        return { taskItems: [{ value: 'task-100', text: '11月开发任务' }] };
      }
      if (action === 'Ecp.TimeReport.getAllDetailDatas') {
        return { datas: [] };
      }
      if (action === 'Ecp.TimeReport.getActivityTypeItem') {
        return { typeItems: [{ text: '產品研發' }, { text: '休假' }] };
      }
      if (action === 'Ecp.TimeReport.getCurProgress') {
        return { progress: 80 };
      }
      if (action === 'Ecp.TimeReport.addMainUnitEntity') {
        return { state: 'ok', entityIds: ['main-1'] };
      }
      if (action === 'Ecp.TimeReport.addDetails') {
        return { state: 'ok' };
      }
      throw new Error(`Unexpected Action ${action}`);
    },
  }, async () => {
    await timesheetService.autoFillFromGit({
      date: '2026-11-23',
      targetHours: 8,
      leaveHours: 3,
      leaveDetail: '特休假',
      activityType: '產品研發',
    });
  });

  const detailSaveReq = requests.find((r) => r.action === 'Ecp.TimeReport.addDetails');
  assert.ok(detailSaveReq);
  const jsonData = detailSaveReq.payload.jsonData;
  const allDetails = detailSaveReq.payload.allDetails;
  assert.equal(jsonData.length, 2);
  assert.equal(allDetails.length, 2);

  // Leave entry: 3 hours, no task, type 休假
  assert.equal(jsonData[0].workTime, 3);
  assert.equal(jsonData[0].type, '休假');
  assert.equal(jsonData[0].taskId, '');
  assert.equal(jsonData[0].WorkDescription, '休假-特休假');
  assert.equal(jsonData[0].fname, '休假:休假-特休假');
  assert.equal(allDetails[0].trpDetail, '');
  assert.equal(allDetails[0].workHours, 3);
  assert.equal(allDetails[0].description, '休假-特休假');
  assert.equal(allDetails[0].date, '2026-11-23T00:00:00.000Z');

  // Dev entry: 5 hours (8 - 3 = 5), task-100, type 產品研發
  assert.equal(jsonData[1].workTime, 5);
  assert.equal(jsonData[1].type, '產品研發');
  assert.equal(jsonData[1].taskId, 'task-100');
  assert.ok(jsonData[1].fname.startsWith('11月开发任务:產品研發:'), `Expected fname to start with task name, got ${jsonData[1].fname}`);
  assert.ok(!jsonData[1].fname.includes('task-100'), 'fname must not contain raw taskId UUID');
  assert.equal(allDetails[1].trpDetail, '');
  assert.equal(allDetails[1].workHours, 5);
  assert.equal(allDetails[1].date, '2026-11-23T00:00:00.000Z');
});

test('distributeManpowerHours enforces units digit <= 5 and prefers <= 3 while preserving exact total', () => {
  for (const total of [430, 518, 538, 553, 583, 603, 637, 795, 815, 919]) {
    const dist = distributeManpowerHours(total, { monthNumber: 12 });
    assert.equal(dist.pmHours + dist.saHours + dist.pgHours, total, `total=${total}`);
    assert.ok(dist.withinMaxDigit, `Expected digits <= 5 for ${total}, got ${JSON.stringify(dist)}`);
    assert.ok(dist.withinPreferredDigit, `Expected digits <= 3 for ${total}, got ${JSON.stringify(dist)}`);
    assert.ok(dist.saHours >= dist.pgHours, `Expected SA >= PG for ${total}`);
  }

  // Respect explicit PM/SA/PG values when sum matches
  const explicit = distributeManpowerHours(538, { pmHours: 42, saHours: 254, pgHours: 242 });
  assert.equal(explicit.pmHours, 42);
  assert.equal(explicit.saHours, 254);
  assert.equal(explicit.pgHours, 242);
  assert.equal(explicit.withinMaxDigit, true);

  assert.throws(() => distributeManpowerHours(538, { pmHours: 42, saHours: 250, pgHours: 240 }), /must equal/);
});

test('stripHtmlToLines and buildMonthlySignoffText clean rich-text ECP descriptions', () => {
  const lines = stripHtmlToLines('<h3>标题&nbsp;A</h3><p>第一行 &amp; 第二项<br />第三行&times;2</p><ul><li>条目一</li></ul>');
  assert.deepEqual(lines, ['标题 A', '第一行 & 第二项', '第三行×2', '- 条目一']);

  const txt = buildMonthlySignoffText('2026年Aile生态开发人时案', 12);
  assert.equal(txt.subject, '2026年Aile生态开发人时案-12月待簽核文件');
  assert.ok(txt.description.includes('12月人力試算表'));
});

test('sharedFormService creates sign-off with serial number, uploads Ecp.Document attachments, and submits', async () => {
  const calls: Array<{ method: string; action: string; payload?: any }> = [];
  const client = ecpClient as any;
  const origPost = client.postAction;
  const origPostSession = client.postSessionAction;
  const origUpload = client.uploadEntityDocument;
  const origProfile = client.getCurrentUserProfile;

  client.getCurrentUserProfile = async () => ({
    userId: 'user-pos-1',
    userName: '宋秋雨 (課副理)',
    departmentId: 'dept-1',
    departmentName: 'NJCRM開發部(課)',
    duty: '課副理',
  });
  client.postAction = async (action: string, payload?: any) => {
    calls.push({ method: 'postAction', action, payload });
    if (action === 'EFF.SharedForm.getSerialNumber') return { serialNumber: '202612-099' };
    if (action === 'EFF.SharedForm.save') return { entityIds: ['sf-1'] };
    if (action === 'EFF.SharedForm.getFormData') {
      return {
        editDataJson: JSON.stringify({
          FId: 'sf-1',
          FSerialNum: '202612-099',
          FStatus: calls.some((c) => c.action === 'EFF.SharedForm.submit') ? 'DepMgrAudit' : 'New',
          FStatus$: calls.some((c) => c.action === 'EFF.SharedForm.submit') ? '上層主管審核中' : '新建',
          FEditId: SHARED_FORM_EDIT_IDS.OTHER,
          FEditId$: '簽呈(其他)',
          FSubject: '2026年Aile生态开发人时案-12月待簽核文件',
          FDescription: '测试说明',
          FName: '宋秋雨 (課副理)的申請單',
        }),
      };
    }
    if (action === 'EFF.SharedForm.submit') return { processIds: ['proc-1'], entityIds: ['sf-1'] };
    throw new Error(`Unexpected action ${action}`);
  };
  client.postSessionAction = async () => ({ data: { records: [] } });
  client.uploadEntityDocument = async (input: any) => {
    calls.push({ method: 'upload', action: 'Ecp.Document.UploadEntityDocument', payload: input });
    return { id: 'doc-1', fileName: 'test.xlsx', size: 123 };
  };

  try {
    const svc = new SharedFormService();
    const res = await svc.createSharedForm({
      formType: 'OTHER',
      subject: '2026年Aile生态开发人时案-12月待簽核文件',
      description: '测试说明',
      attachments: [{ filePath: 'E:\\fake\\test.xlsx', description: '测试附件' }],
      submitImmediately: true,
    });
    assert.equal(res.entityId, 'sf-1');
    assert.equal(res.serialNumber, '202612-099');
    assert.equal(res.processId, 'proc-1');
    assert.equal(res.status, '上層主管審核中');
    assert.equal(res.attachments.length, 1);

    const saveCall = calls.find((c) => c.action === 'EFF.SharedForm.save');
    assert.ok(Array.isArray(saveCall?.payload.data));
    assert.equal(saveCall?.payload.data[0].FSerialNum, '202612-099');

    const uploadCall = calls.find((c) => c.method === 'upload');
    assert.equal(uploadCall?.payload.unitId, SHARED_FORM_UNIT_ID);
    assert.equal(uploadCall?.payload.entityId, 'sf-1');
  } finally {
    client.postAction = origPost;
    client.postSessionAction = origPostSession;
    client.uploadEntityDocument = origUpload;
    client.getCurrentUserProfile = origProfile;
  }
});

test('taskService.closeTask updates description, runs finish check, and submits FinishAudit', async () => {
  const actions: string[] = [];
  const service = new TaskService();

  const res = await withEcpMocks({
    postAction: async (action, payload = {}) => {
      actions.push(action);
      if (action === 'Ecp.Task.save') {
        assert.ok(Array.isArray(payload.data));
        assert.equal(payload.data[0].FTaskDescription, '精简总结');
        return { entityIds: ['task-1'] };
      }
      if (action === 'Ecp.Task.getFormData') {
        return {
          editDataJson: JSON.stringify({
            FId: 'task-1',
            FName: '12月任务',
            FStatus: actions.includes('Ecp.Task.submit') ? 'FinishAuditing' : 'Executing',
            FStatus$: actions.includes('Ecp.Task.submit') ? '關閉審核中' : '執行中',
            FPredictEndDate: '2026-12-31 23:59',
            FTaskDescription: '精简总结',
          }),
        };
      }
      if (action === 'Ecp.Task.doFinishCheck') return { allFinished: true };
      if (action === 'Ecp.Task.submit') return { processIds: ['proc-close-1'], entityIds: ['task-1'] };
      throw new Error(`Unexpected action ${action}`);
    },
  }, async () => service.closeTask({
    taskId: 'task-1',
    taskDescription: '精简总结',
  }));

  assert.equal(res.processId, 'proc-close-1');
  assert.equal(res.status, '關閉審核中');
  assert.deepEqual(actions, ['Ecp.Task.save', 'Ecp.Task.getFormData', 'Ecp.Task.doFinishCheck', 'Ecp.Task.submit', 'Ecp.Task.getFormData']);
});


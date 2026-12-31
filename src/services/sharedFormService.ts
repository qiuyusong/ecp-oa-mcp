import { ecpClient } from '../clients/ecpClient.js';
import {
  CreateSharedFormInput,
  SharedFormDocumentItem,
  SharedFormItem,
  SharedFormType,
} from '../types/index.js';

export const SHARED_FORM_UNIT_CODE = 'EFF.SharedForm';
export const SHARED_FORM_UNIT_ID = '451fedbb-0b54-442a-83f0-df8468e495a8';
export const SHARED_FORM_LIST_SCHEMA_ID = '5a4c9368-4342-44c6-9f64-aa5ed14fbb0b';

export const SHARED_FORM_EDIT_IDS: Record<SharedFormType, string> = {
  OTHER: '2dc697c9-53a2-475c-ae08-58ded873d34f',
  OPPORTUNITY_PROJECT: '1bfc510f-a7fe-4592-af0a-187f9e540bd0',
  OPPORTUNITY_PROJECT_PURCHASE: 'c90e594d-3b5b-4999-b44f-ea05c84cbf81',
  HR: '972a0bf3-64f4-4061-9899-f10d0b56b8c9',
  FINANCE: '5d8a583f-e545-4ccc-b9a3-8b27c4fdc857',
};

export const SHARED_FORM_TYPE_LABELS: Record<SharedFormType, string> = {
  OTHER: '簽呈(其他)',
  OPPORTUNITY_PROJECT: '簽呈(商機專案)',
  OPPORTUNITY_PROJECT_PURCHASE: '簽呈(商機專案暨採購)',
  HR: '簽呈(人資)',
  FINANCE: '簽呈(財務)',
};

const EDIT_ID_TO_TYPE: Record<string, SharedFormType> = Object.fromEntries(
  Object.entries(SHARED_FORM_EDIT_IDS).map(([k, v]) => [v, k as SharedFormType])
);

function formatFillDate(date: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export class SharedFormService {
  /**
   * List shared forms / sign-offs (簽呈).
   */
  public async listSharedForms(filter?: {
    keyword?: string;
    formType?: SharedFormType;
    onlyMine?: boolean;
    pageSize?: number;
    pageIndex?: number;
  }): Promise<SharedFormItem[]> {
    const profile = filter?.onlyMine ? await ecpClient.getCurrentUserProfile() : null;
    const res = await ecpClient.postAction<any>('EFF.SharedForm.getListData', {
      pageCode: 'EFF.SharedForm.List',
      schemaId: SHARED_FORM_LIST_SCHEMA_ID,
      pageSize: filter?.pageSize ?? 100,
      pageIndex: filter?.pageIndex ?? 1,
    });
    const records: any[] = Array.isArray(res?.data?.records) ? res.data.records : [];
    const targetEditId = filter?.formType ? SHARED_FORM_EDIT_IDS[filter.formType] : undefined;
    const kw = filter?.keyword?.trim().toLowerCase();

    return records
      .filter((r) => {
        if (targetEditId && r.FEditId !== targetEditId) return false;
        if (filter?.onlyMine && profile?.userName) {
          const baseName = profile.userName.split('(')[0].trim();
          if (baseName && !String(r.FName || '').includes(baseName)) return false;
        }
        if (kw) {
          const hay = `${r.FSubject || ''} ${r.FSerialNum || ''} ${r.FName || ''} ${r.FEditId$ || ''}`.toLowerCase();
          if (!hay.includes(kw)) return false;
        }
        return true;
      })
      .map((r) => ({
        id: r.FId,
        serialNumber: r.FSerialNum,
        name: r.FName,
        subject: r.FSubject,
        formType: EDIT_ID_TO_TYPE[r.FEditId],
        formTypeLabel: r['FEditId$'],
        editId: r.FEditId,
        status: r.FStatus,
        statusLabel: r['FStatus$'],
      }));
  }

  /**
   * List Ecp.Document attachments linked to a shared form (or any entity).
   */
  public async listEntityDocuments(
    entityId: string,
    unitId: string = SHARED_FORM_UNIT_ID
  ): Promise<SharedFormDocumentItem[]> {
    const res = await ecpClient.postSessionAction<any>(
      'Ecp.Document.getListData',
      {
        masterUnitId: unitId,
        masterEntityId: entityId,
        pageSize: 100,
        pageIndex: 1,
      },
      { pageCode: 'Ecp.Document.SlaveList' }
    );
    const records: any[] = Array.isArray(res?.data?.records) ? res.data.records : [];
    return records.map((d) => ({
      id: d.FId,
      name: d.FName,
      size: Number(d.FSize || 0),
      description: d.FDescription || undefined,
      uploadTime: d.FUploadTime || d.FCreateTime || undefined,
      uploader: d['FUserId$'] || undefined,
      status: d['FStatus$'] || d.FStatus || undefined,
    }));
  }

  /**
   * Get full details of a shared form including its Ecp.Document attachments.
   */
  public async getSharedForm(entityId: string, editId?: string): Promise<SharedFormItem> {
    const res = await ecpClient.postAction<any>('EFF.SharedForm.getFormData', {
      pageCode: 'EFF.SharedForm.Form',
      entityId,
      ...(editId ? { editId } : {}),
    });
    const d = typeof res?.editDataJson === 'string' ? JSON.parse(res.editDataJson) : (res?.editDataJson || {});
    let documents: SharedFormDocumentItem[] = [];
    try {
      documents = await this.listEntityDocuments(entityId, SHARED_FORM_UNIT_ID);
    } catch {
      documents = [];
    }
    return {
      id: d.FId || entityId,
      serialNumber: d.FSerialNum,
      name: d.FName,
      subject: d.FSubject,
      description: d.FDescription,
      formType: EDIT_ID_TO_TYPE[d.FEditId],
      formTypeLabel: d['FEditId$'],
      editId: d.FEditId,
      status: d.FStatus,
      statusLabel: d['FStatus$'],
      applicantId: d.FRevPersonId,
      applicantName: d['FRevPersonId$'],
      departmentId: d.FDepartmentId,
      departmentName: d['FDepartmentId$'],
      fillDate: d.FFillDate,
      duty: d.FDuty,
      documents,
    };
  }

  /**
   * Create a new shared form (按月签呈 / 专案签呈 / 采购 / 人资 / 财务),
   * auto-generate serial number, upload Ecp.Document attachments, and optionally submit workflow.
   */
  public async createSharedForm(input: CreateSharedFormInput): Promise<{
    success: boolean;
    entityId: string;
    serialNumber: string;
    formType: SharedFormType;
    formTypeLabel: string;
    status: string;
    processId?: string;
    attachments: Array<{ id: string; fileName: string; size: number }>;
    message: string;
  }> {
    const formType: SharedFormType = input.formType || 'OTHER';
    const editId = SHARED_FORM_EDIT_IDS[formType];
    const formTypeLabel = SHARED_FORM_TYPE_LABELS[formType];

    // 1. Resolve current user profile defaults
    const profile = await ecpClient.getCurrentUserProfile();

    // 2. Obtain official serial number matching SharedFormList_Edit.js
    const snRes = await ecpClient.postAction<any>('EFF.SharedForm.getSerialNumber', { FEditId: editId });
    const serialNumber = snRes?.serialNumber;
    if (!serialNumber) {
      throw new Error(`ECP failed to generate serial number for ${formTypeLabel}.`);
    }

    // 3. Build & save draft record
    const formData: Record<string, any> = {
      FName: profile.userName ? `${profile.userName}的申請單` : '申請單',
      FStatus: 'New',
      FSerialNum: serialNumber,
      FFillDate: formatFillDate(),
      FFillPersonId: profile.userId,
      FRevPersonId: profile.userId,
      FDepartmentId: profile.departmentId,
      FDuty: profile.duty,
      FEditId: editId,
      FSubject: input.subject,
      FDescription: input.description,
      ...(input.extraFields || {}),
    };

    const saveRes = await ecpClient.postAction<any>('EFF.SharedForm.save', {
      data: [formData],
    });
    const entityId = saveRes?.entityIds?.[0] || saveRes?.entityId || saveRes?.id;
    if (!entityId) {
      throw new Error('ECP EFF.SharedForm.save returned no entityId.');
    }

    // 4. Upload attachments into Ecp.Document (exact table backing the "附件" tab)
    const uploadedAttachments: Array<{ id: string; fileName: string; size: number }> = [];
    for (const att of input.attachments || []) {
      const uploaded = await ecpClient.uploadEntityDocument({
        unitId: SHARED_FORM_UNIT_ID,
        entityId,
        filePath: att.filePath,
        description: att.description,
      });
      uploadedAttachments.push(uploaded);
    }

    // 5. Optionally submit into approval workflow
    let status = 'New';
    let processId: string | undefined;
    if (input.submitImmediately) {
      const submitted = await this.submitSharedForm(entityId, editId);
      status = submitted.status;
      processId = submitted.processId;
    }

    return {
      success: true,
      entityId,
      serialNumber,
      formType,
      formTypeLabel,
      status,
      processId,
      attachments: uploadedAttachments,
      message: input.submitImmediately
        ? `${formTypeLabel}「${input.subject}」（单号 ${serialNumber}）已创建并送审，上传附件 ${uploadedAttachments.length} 个。`
        : `${formTypeLabel}「${input.subject}」（单号 ${serialNumber}）草稿已创建，上传附件 ${uploadedAttachments.length} 个。`,
    };
  }

  /**
   * Submit an existing shared form draft into its approval workflow.
   */
  public async submitSharedForm(entityId: string, editId?: string): Promise<{
    success: boolean;
    entityId: string;
    serialNumber?: string;
    status: string;
    processId?: string;
    message: string;
  }> {
    const getRes = await ecpClient.postAction<any>('EFF.SharedForm.getFormData', {
      pageCode: 'EFF.SharedForm.Form',
      entityId,
      ...(editId ? { editId } : {}),
    });
    const d = typeof getRes?.editDataJson === 'string' ? JSON.parse(getRes.editDataJson) : (getRes?.editDataJson || {});
    if (!d || (!d.FId && !entityId)) {
      throw new Error(`Shared form ${entityId} not found.`);
    }

    const submitPayload: Record<string, any> = {
      FId: d.FId || entityId,
      FName: d.FName,
      FStatus: d.FStatus,
      FSerialNum: d.FSerialNum,
      FFillDate: d.FFillDate,
      FFillPersonId: d.FFillPersonId,
      FRevPersonId: d.FRevPersonId,
      FDepartmentId: d.FDepartmentId,
      FDuty: d.FDuty,
      FEditId: d.FEditId || editId,
      FSubject: d.FSubject,
      FDescription: d.FDescription,
    };
    // Preserve optional project sign-off fields if present
    for (const k of ['FBExpectedDate', 'FOExpectedDate', 'FKExpectedDate', 'FPExpectedDate', 'FProjectCount', 'F_News', 'FAdvancePerchase']) {
      if (d[k] !== undefined && d[k] !== null && d[k] !== '') submitPayload[k] = d[k];
    }

    const submitRes = await ecpClient.postAction<any>('EFF.SharedForm.submit', {
      entityIds: [entityId],
      forms: [submitPayload],
    });
    const processId = submitRes?.processIds?.[0];
    const verify = await this.getSharedForm(entityId, d.FEditId || editId);
    return {
      success: true,
      entityId,
      serialNumber: verify.serialNumber,
      status: verify.statusLabel || verify.status || 'Submitted',
      processId,
      message: `签呈 ${verify.serialNumber || entityId} 已送审，当前状态：${verify.statusLabel || verify.status}。`,
    };
  }
}

export const sharedFormService = new SharedFormService();

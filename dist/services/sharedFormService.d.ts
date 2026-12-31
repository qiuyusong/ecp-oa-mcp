import { CreateSharedFormInput, SharedFormDocumentItem, SharedFormItem, SharedFormType } from '../types/index.js';
export declare const SHARED_FORM_UNIT_CODE = "EFF.SharedForm";
export declare const SHARED_FORM_UNIT_ID = "451fedbb-0b54-442a-83f0-df8468e495a8";
export declare const SHARED_FORM_LIST_SCHEMA_ID = "5a4c9368-4342-44c6-9f64-aa5ed14fbb0b";
export declare const SHARED_FORM_EDIT_IDS: Record<SharedFormType, string>;
export declare const SHARED_FORM_TYPE_LABELS: Record<SharedFormType, string>;
export declare class SharedFormService {
    /**
     * List shared forms / sign-offs (簽呈).
     */
    listSharedForms(filter?: {
        keyword?: string;
        formType?: SharedFormType;
        onlyMine?: boolean;
        pageSize?: number;
        pageIndex?: number;
    }): Promise<SharedFormItem[]>;
    /**
     * List Ecp.Document attachments linked to a shared form (or any entity).
     */
    listEntityDocuments(entityId: string, unitId?: string): Promise<SharedFormDocumentItem[]>;
    /**
     * Get full details of a shared form including its Ecp.Document attachments.
     */
    getSharedForm(entityId: string, editId?: string): Promise<SharedFormItem>;
    /**
     * Create a new shared form (按月签呈 / 专案签呈 / 采购 / 人资 / 财务),
     * auto-generate serial number, upload Ecp.Document attachments, and optionally submit workflow.
     */
    createSharedForm(input: CreateSharedFormInput): Promise<{
        success: boolean;
        entityId: string;
        serialNumber: string;
        formType: SharedFormType;
        formTypeLabel: string;
        status: string;
        processId?: string;
        attachments: Array<{
            id: string;
            fileName: string;
            size: number;
        }>;
        message: string;
    }>;
    /**
     * Submit an existing shared form draft into its approval workflow.
     */
    submitSharedForm(entityId: string, editId?: string): Promise<{
        success: boolean;
        entityId: string;
        serialNumber?: string;
        status: string;
        processId?: string;
        message: string;
    }>;
}
export declare const sharedFormService: SharedFormService;

import { AxiosInstance } from 'axios';
type EcpResponse<T> = T & {
    _header_?: {
        success?: boolean;
        errorCode?: string;
        errorMessage?: string;
        message?: string;
    };
    _failed?: boolean;
    code?: string;
    message?: string;
};
export declare function actionPath(action: string, query?: Record<string, string>): string;
export declare function assertEcpSuccess<T>(path: string, data: EcpResponse<T>): EcpResponse<T>;
export declare class EcpClient {
    private readonly client;
    private tokenId;
    private sessionCookie;
    private onlineUserId;
    private employeeId;
    private loginPromise;
    private employeeIdPromise;
    constructor(options?: {
        baseUrl?: string;
        username?: string;
        password?: string;
        tokenId?: string;
        userId?: string;
        tenantId?: string;
        client?: AxiosInstance;
    });
    private readonly options;
    login(): Promise<boolean>;
    private applyAccountToken;
    private updateSessionCookies;
    private sessionConfig;
    getUserId(): Promise<string>;
    /**
     * Resolve the ECP Employee ID (distinct from position/account User ID returned by token/apply).
     * Required by TimeReport and Task Actions.
     */
    getEmployeeId(): Promise<string>;
    postAction<T = any>(action: string, payload?: Record<string, any>): Promise<T>;
    post<T = any>(path: string, payload?: Record<string, any>): Promise<T>;
    get<T = any>(path: string, params?: Record<string, any>): Promise<T>;
    /**
     * Call a raw browser-session Quicksilver endpoint (e.g. /Ecp.Document.getListData.data?pageCode=...)
     * where the backend requires ActionContext.getPage() to be populated via session cookie + query pageCode.
     */
    postSessionAction<T = any>(action: string, payload?: Record<string, any>, query?: Record<string, string>): Promise<T>;
    /**
     * Upload a local file as an Ecp.Document entity attachment (used by EFF.SharedForm "附件" tab, etc.).
     */
    uploadEntityDocument(input: {
        unitId: string;
        entityId: string;
        filePath: string;
        description?: string;
    }): Promise<{
        id: string;
        fileName: string;
        size: number;
    }>;
    /**
     * Fetch current logged-in position user profile from EFF.SharedForm defaults / Qs.OnlineUser.
     */
    getCurrentUserProfile(): Promise<{
        userId: string;
        userName: string;
        departmentId: string;
        departmentName: string;
        duty: string;
    }>;
}
export declare const ecpClient: EcpClient;
export {};

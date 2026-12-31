import axios from 'axios';
import fs from 'node:fs';
import path from 'node:path';
import { config } from '../config/env.js';
export function actionPath(action, query = {}) {
    const parts = action.split('.');
    const method = parts.pop();
    const unit = parts.join('.');
    if (!unit || !method || !/^(?:Ecp|Qs|Wf|EFF)(?:\.[A-Za-z0-9_]+)+$/.test(unit) || !/^[A-Za-z0-9_]+$/.test(method)) {
        throw new Error(`Invalid ECP Action name: ${action}`);
    }
    const route = method === 'getListData' ? 'qsvd-list' : 'qsvd-action';
    const queryString = new URLSearchParams(query).toString();
    return `/${route}/${unit}.${method}.data${queryString ? `?${queryString}` : ''}`;
}
export function assertEcpSuccess(path, data) {
    if (data?._header_?.success === false || data?._failed === true) {
        const header = data._header_;
        throw new Error(`ECP Action Error [${path}]: ${header?.errorMessage || header?.message || header?.errorCode || data.code || data.message || 'request failed'}`);
    }
    return data;
}
export class EcpClient {
    client;
    tokenId = config.ecp.authToken || null;
    sessionCookie = null;
    onlineUserId = config.user.userId || null;
    employeeId = null;
    loginPromise = null;
    employeeIdPromise = null;
    constructor(options = {}) {
        this.options = {
            baseUrl: options.baseUrl || config.ecp.baseUrl,
            username: options.username ?? config.ecp.username,
            password: options.password ?? config.ecp.password,
            tenantId: options.tenantId ?? config.ecp.tenantId,
        };
        this.tokenId = options.tokenId ?? this.tokenId;
        this.onlineUserId = options.userId ?? this.onlineUserId;
        this.client = options.client || axios.create({
            baseURL: this.options.baseUrl,
            timeout: 15000,
            proxy: process.env.ECP_USE_PROXY === 'true' ? undefined : false,
            headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        });
    }
    options;
    async login() {
        if (this.tokenId)
            return true;
        if (!this.options.username || !this.options.password)
            return false;
        if (!this.loginPromise) {
            this.loginPromise = this.applyAccountToken().finally(() => {
                this.loginPromise = null;
            });
        }
        return this.loginPromise;
    }
    async applyAccountToken() {
        const path = '/openapi/aile/token/apply';
        try {
            const res = await this.client.post(path, {
                loginType: 'account',
                loginName: this.options.username,
                password: this.options.password,
                language: 'zh-tw',
            });
            this.updateSessionCookies(res.headers['set-cookie']);
            const data = assertEcpSuccess(path, res.data);
            if (!data.tokenId)
                throw new Error('ECP login succeeded without tokenId');
            this.tokenId = data.tokenId;
            this.employeeId = data.employee?.id || this.employeeId;
            this.onlineUserId = data.user?.id || data.employee?.id || this.onlineUserId;
            return true;
        }
        catch (err) {
            throw new Error(`ECP login failed: ${err.response?.data?._header_?.errorMessage || err.message || err}`);
        }
    }
    updateSessionCookies(setCookie) {
        if (!setCookie)
            return;
        const cookies = new Map();
        for (const pair of this.sessionCookie?.split('; ') || []) {
            const separator = pair.indexOf('=');
            if (separator > 0)
                cookies.set(pair.slice(0, separator), pair);
        }
        for (const value of Array.isArray(setCookie) ? setCookie : [setCookie]) {
            const pair = value.split(';', 1)[0];
            const separator = pair.indexOf('=');
            if (separator <= 0)
                continue;
            const name = pair.slice(0, separator);
            if (pair.slice(separator + 1) === '')
                cookies.delete(name);
            else
                cookies.set(name, pair);
        }
        this.sessionCookie = cookies.size ? [...cookies.values()].join('; ') : null;
    }
    sessionConfig() {
        return this.sessionCookie ? { headers: { Cookie: this.sessionCookie } } : undefined;
    }
    async getUserId() {
        if (!this.onlineUserId) {
            await this.login();
        }
        if (!this.onlineUserId) {
            throw new Error('ECP user ID is unavailable; configure valid ECP credentials or USER_ID.');
        }
        return this.onlineUserId;
    }
    /**
     * Resolve the ECP Employee ID (distinct from position/account User ID returned by token/apply).
     * Required by TimeReport and Task Actions.
     */
    async getEmployeeId() {
        if (this.employeeId)
            return this.employeeId;
        await this.login();
        if (this.employeeId)
            return this.employeeId;
        if (!this.employeeIdPromise) {
            this.employeeIdPromise = (async () => {
                try {
                    const online = await this.postAction('Ecp.Aile.getOnlineUser', {});
                    if (online?.userId) {
                        this.employeeId = String(online.userId);
                        return this.employeeId;
                    }
                }
                catch {
                    // Fallback to Quicksilver employee info endpoint
                }
                try {
                    const emp = await this.postAction('Qs.OnlineUser.getCurrentUserInformation', { type: 'employee' });
                    if (emp?.userId) {
                        this.employeeId = String(emp.userId);
                        return this.employeeId;
                    }
                }
                catch {
                    // Ignore and fall back to onlineUserId below
                }
                return null;
            })().finally(() => {
                this.employeeIdPromise = null;
            });
        }
        const resolved = await this.employeeIdPromise;
        if (resolved)
            return resolved;
        return this.getUserId();
    }
    async postAction(action, payload = {}) {
        if (!await this.login()) {
            throw new Error('ECP credentials are required to call Action endpoints.');
        }
        const { pageCode, ...actionArgs } = payload;
        const path = actionPath(action, typeof pageCode === 'string' ? { pageCode } : {});
        const request = {
            ...actionArgs,
            _header_: { ...(payload._header_ || {}), tokenId: this.tokenId },
        };
        try {
            const res = await this.client.post(path, request, this.sessionConfig());
            this.updateSessionCookies(res.headers['set-cookie']);
            return assertEcpSuccess(path, res.data);
        }
        catch (err) {
            if (err.message?.startsWith(`ECP Action Error [${path}]:`))
                throw err;
            const detail = err.response?.data?._header_?.errorMessage
                || err.response?.data?._header_?.message
                || err.response?.data?.message
                || err.message;
            throw new Error(`ECP Action Error [${path}]: ${detail}`);
        }
    }
    async post(path, payload = {}) {
        await this.login();
        try {
            const body = this.tokenId && path.startsWith('/openapi/')
                ? { ...payload, _header_: { ...(payload._header_ || {}), tokenId: this.tokenId } }
                : payload;
            const res = await this.client.post(path, body, this.sessionConfig());
            this.updateSessionCookies(res.headers['set-cookie']);
            return assertEcpSuccess(path, res.data);
        }
        catch (err) {
            throw new Error(`ECP API Error [${path}]: ${err.response?.data?._header_?.errorMessage || err.response?.data?.message || err.message}`);
        }
    }
    async get(path, params = {}) {
        await this.login();
        try {
            const res = await this.client.get(path, { params, ...this.sessionConfig() });
            this.updateSessionCookies(res.headers['set-cookie']);
            return res.data;
        }
        catch (err) {
            throw new Error(`ECP API Error [${path}]: ${err.response?.data?.message || err.message}`);
        }
    }
    /**
     * Call a raw browser-session Quicksilver endpoint (e.g. /Ecp.Document.getListData.data?pageCode=...)
     * where the backend requires ActionContext.getPage() to be populated via session cookie + query pageCode.
     */
    async postSessionAction(action, payload = {}, query = {}) {
        if (!await this.login()) {
            throw new Error('ECP credentials are required to call session Action endpoints.');
        }
        const qs = new URLSearchParams(query).toString();
        const urlPath = `/${action}.data${qs ? `?${qs}` : ''}`;
        try {
            const res = await this.client.post(urlPath, payload, this.sessionConfig());
            this.updateSessionCookies(res.headers['set-cookie']);
            return assertEcpSuccess(urlPath, res.data);
        }
        catch (err) {
            if (err.message?.startsWith(`ECP Action Error [${urlPath}]:`))
                throw err;
            const detail = err.response?.data?._header_?.errorMessage
                || err.response?.data?._header_?.message
                || err.response?.data?.message
                || err.message;
            throw new Error(`ECP Action Error [${urlPath}]: ${detail}`);
        }
    }
    /**
     * Upload a local file as an Ecp.Document entity attachment (used by EFF.SharedForm "附件" tab, etc.).
     */
    async uploadEntityDocument(input) {
        if (!await this.login()) {
            throw new Error('ECP credentials are required to upload documents.');
        }
        const resolvedPath = path.resolve(input.filePath);
        if (!fs.existsSync(resolvedPath)) {
            throw new Error(`File not found: ${resolvedPath}`);
        }
        const fileBuf = fs.readFileSync(resolvedPath);
        const fileName = path.basename(resolvedPath);
        const ext = path.extname(fileName).toLowerCase();
        const mimeMap = {
            '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            '.xls': 'application/vnd.ms-excel',
            '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            '.doc': 'application/msword',
            '.pdf': 'application/pdf',
            '.png': 'image/png',
            '.jpg': 'image/jpeg',
            '.jpeg': 'image/jpeg',
            '.txt': 'text/plain',
            '.csv': 'text/csv',
            '.zip': 'application/zip',
        };
        const mime = mimeMap[ext] || 'application/octet-stream';
        const formData = new FormData();
        formData.append('args', encodeURIComponent(JSON.stringify({
            unitId: input.unitId,
            entityId: input.entityId,
            description: input.description || '',
        })));
        formData.append('file', new Blob([fileBuf], { type: mime }), fileName);
        const url = `${this.options.baseUrl.replace(/\/$/, '')}/Ecp.Document.UploadEntityDocument.data`;
        const headers = {};
        if (this.sessionCookie)
            headers.Cookie = this.sessionCookie;
        const resp = await fetch(url, { method: 'POST', headers, body: formData });
        const text = await resp.text();
        if (!resp.ok) {
            throw new Error(`ECP document upload failed (${resp.status}): ${text.slice(0, 300)}`);
        }
        let parsed;
        try {
            parsed = JSON.parse(text);
        }
        catch {
            throw new Error(`ECP document upload returned invalid JSON: ${text.slice(0, 300)}`);
        }
        assertEcpSuccess('/Ecp.Document.UploadEntityDocument.data', parsed);
        if (!parsed?.id) {
            throw new Error(`ECP document upload returned no document id: ${text.slice(0, 300)}`);
        }
        return { id: String(parsed.id), fileName, size: fileBuf.byteLength };
    }
    /**
     * Fetch current logged-in position user profile from EFF.SharedForm defaults / Qs.OnlineUser.
     */
    async getCurrentUserProfile() {
        const userId = await this.getUserId();
        try {
            const html = String(await this.get('/EFF.SharedForm.Form.page?args=' + encodeURIComponent(JSON.stringify({
                editId: '2dc697c9-53a2-475c-ae08-58ded873d34f',
            }))));
            const match = html.match(/var clientData = (\{[\s\S]*?\});/);
            if (match) {
                const cd = JSON.parse(match[1]);
                const d = cd?.editJson?.data || {};
                const userName = String(d.FFillPersonId$ || config.user.userName || '');
                const dutyMatch = userName.match(/\(([^)]+)\)/);
                return {
                    userId: String(d.FFillPersonId || userId),
                    userName,
                    departmentId: String(d.FDepartmentId || config.user.departmentId || ''),
                    departmentName: String(d.FDepartmentId$ || ''),
                    duty: String(d.FDuty || (dutyMatch ? dutyMatch[1] : '')),
                };
            }
        }
        catch {
            // Fallback to config / userId below
        }
        return {
            userId,
            userName: config.user.userName || '',
            departmentId: config.user.departmentId || '',
            departmentName: '',
            duty: '',
        };
    }
}
export const ecpClient = new EcpClient();
//# sourceMappingURL=ecpClient.js.map
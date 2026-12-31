import { GenerateMonthlyDocsInput, GenerateMonthlyDocsResult } from '../types/index.js';
export declare class MonthlyDocService {
    /**
     * Generate monthly manpower calculation Excel + acceptance Word doc from ECP tasks,
     * optionally create the monthly sign-off draft with Ecp.Document attachments and submit it.
     */
    generateMonthlyDocs(input: GenerateMonthlyDocsInput): Promise<GenerateMonthlyDocsResult>;
}
export declare const monthlyDocService: MonthlyDocService;

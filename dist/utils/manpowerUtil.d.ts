import { ManpowerDistribution } from '../types/index.js';
/**
 * Distribute total hours into PM / SA / PG following team conventions:
 * - PM defaults to 41~42h (for normal months) or 52h (for heavy/multi-team months >= 800h)
 * - Remaining hours split roughly 50/50 between SA and PG (SA >= PG)
 * - Every item's units digit is constrained to <= 5, and preferably <= 3
 */
export declare function distributeManpowerHours(totalHours: number, options?: {
    pmHours?: number;
    saHours?: number;
    pgHours?: number;
    monthNumber?: number;
}): ManpowerDistribution;
/**
 * Strip HTML tags & decode common entities from ECP rich-text task descriptions into clean lines.
 */
export declare function stripHtmlToLines(raw: string): string[];
/**
 * Build standard monthly sign-off subject & body matching historical ECP records.
 */
export declare function buildMonthlySignoffText(projectName: string, monthNumber: number): {
    subject: string;
    description: string;
};

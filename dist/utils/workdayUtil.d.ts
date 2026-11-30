/**
 * Utility for Chinese statutory workdays and holidays
 */
/**
 * 判断指定日期是否为法定工作日
 */
export declare function isWorkday(dateStr: string): boolean;
/**
 * 获取指定月份（YYYY-MM）中截至 upToDate 的所有工作日列表
 */
export declare function getMonthWorkdays(yearMonth: string, upToDate?: string): string[];

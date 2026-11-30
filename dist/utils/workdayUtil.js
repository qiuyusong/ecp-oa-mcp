/**
 * Utility for Chinese statutory workdays and holidays
 */
// 2026 Chinese statutory holidays (off days)
const HOLIDAYS_2026 = new Set([
    // 元旦
    '2026-01-01', '2026-01-02', '2026-01-03',
    // 春节
    '2026-02-15', '2026-02-16', '2026-02-17', '2026-02-18', '2026-02-19', '2026-02-20', '2026-02-21', '2026-02-22', '2026-02-23',
    // 清明
    '2026-04-04', '2026-04-05', '2026-04-06',
    // 劳动节
    '2026-05-01', '2026-05-02', '2026-05-03', '2026-05-04', '2026-05-05',
    // 端午
    '2026-06-19', '2026-06-20', '2026-06-21',
    // 中秋 / 国庆
    '2026-10-01', '2026-10-02', '2026-10-03', '2026-10-04', '2026-10-05', '2026-10-06', '2026-10-07',
]);
// 2026 Chinese makeup workdays (weekends adjusted to be workdays)
const MAKEUP_WORKDAYS_2026 = new Set([
    '2026-01-04', // 周日补元旦
    '2026-02-14', // 周六补春节
    '2026-02-28', // 周六补春节
    '2026-04-26', // 周日补劳动节
    '2026-05-09', // 周六补劳动节
    '2026-09-27', // 周日补国庆
    '2026-10-10', // 周六补国庆
]);
/**
 * 判断指定日期是否为法定工作日
 */
export function isWorkday(dateStr) {
    if (MAKEUP_WORKDAYS_2026.has(dateStr)) {
        return true;
    }
    if (HOLIDAYS_2026.has(dateStr)) {
        return false;
    }
    const [year, month, day] = dateStr.split('-').map(Number);
    const d = new Date(year, month - 1, day);
    const dayOfWeek = d.getDay();
    // 0 为周日，6 为周六
    return dayOfWeek >= 1 && dayOfWeek <= 5;
}
/**
 * 获取指定月份（YYYY-MM）中截至 upToDate 的所有工作日列表
 */
export function getMonthWorkdays(yearMonth, upToDate) {
    const [y, m] = yearMonth.split('-').map(Number);
    const daysInMonth = new Date(y, m, 0).getDate();
    const workdays = [];
    const limitDate = upToDate || `${yearMonth}-${String(daysInMonth).padStart(2, '0')}`;
    for (let day = 1; day <= daysInMonth; day++) {
        const dateStr = `${yearMonth}-${String(day).padStart(2, '0')}`;
        if (dateStr > limitDate)
            break;
        if (isWorkday(dateStr)) {
            workdays.push(dateStr);
        }
    }
    return workdays;
}
//# sourceMappingURL=workdayUtil.js.map
/**
 * Utility for Chinese statutory workdays and holidays
 */
// 2026 & 2027 Chinese statutory holidays (off days)
// Sources: 国务院办公厅关于2026年/2027年部分节假日安排的通知（2027年：国办发明电〔2026〕10号）
const HOLIDAYS = new Set([
    // --- 2026 ---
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
    // --- 2027 ---
    // 元旦（1月1日周五至1月3日周日，共3天）
    '2027-01-01', '2027-01-02', '2027-01-03',
    // 春节（2月5日除夕至2月13日初八，共9天）
    '2027-02-05', '2027-02-06', '2027-02-07', '2027-02-08', '2027-02-09', '2027-02-10', '2027-02-11', '2027-02-12', '2027-02-13',
    // 清明（4月3日周六至4月5日周一，共3天）
    '2027-04-03', '2027-04-04', '2027-04-05',
    // 劳动节（5月1日周六至5月5日周三，共5天）
    '2027-05-01', '2027-05-02', '2027-05-03', '2027-05-04', '2027-05-05',
    // 端午（6月9日周三，共1天）
    '2027-06-09',
    // 中秋（9月15日周三，共1天）
    '2027-09-15',
    // 国庆（10月1日周五至10月7日周四，共7天）
    '2027-10-01', '2027-10-02', '2027-10-03', '2027-10-04', '2027-10-05', '2027-10-06', '2027-10-07',
]);
// 2026 & 2027 Chinese makeup workdays (weekends adjusted to be workdays)
const MAKEUP_WORKDAYS = new Set([
    // --- 2026 ---
    '2026-01-04', // 周日补元旦
    '2026-02-14', // 周六补春节
    '2026-02-28', // 周六补春节
    '2026-04-26', // 周日补劳动节
    '2026-05-09', // 周六补劳动节
    '2026-09-27', // 周日补国庆
    '2026-10-10', // 周六补国庆
    // --- 2027 ---
    '2027-01-31', // 周日补春节
    '2027-02-14', // 周日补春节
    '2027-05-08', // 周六补劳动节
    '2027-09-26', // 周日补国庆
    '2027-10-09', // 周六补国庆
]);
/**
 * 判断指定日期是否为法定工作日
 */
export function isWorkday(dateStr) {
    if (MAKEUP_WORKDAYS.has(dateStr)) {
        return true;
    }
    if (HOLIDAYS.has(dateStr)) {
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
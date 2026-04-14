import { getFirstDayOfMonth, getDaysInMonth, formatToISO } from './dateUtils';

export interface CalCell {
    dateStr: string;
    day: number;
    flow: string | null;
    isLogged: boolean;
    isToday: boolean;
    isFuture: boolean;
}

/**
 * Pre-computes the entire month grid as rows of 7 cells.
 * This keeps the UI component (MonthGrid) pure and focused on rendering.
 */
export function buildWeekRows(
    year: number,
    month: number,
    todayISO: string,
    flowMap: Record<string, string | null>,
    loggedDates: Set<string>
): (CalCell | null)[][] {
    const firstDow = getFirstDayOfMonth(year, month);
    const daysInMonth = getDaysInMonth(year, month);
    
    // Fill initial empty cells (null) for the start of the month
    const cells: (CalCell | null)[] = Array(firstDow).fill(null);

    for (let d = 1; d <= daysInMonth; d++) {
        const dateStr = formatToISO(year, month, d);
        cells.push({
            dateStr,
            day: d,
            flow: flowMap[dateStr] ?? null,
            isLogged: loggedDates.has(dateStr),
            isToday: dateStr === todayISO,
            isFuture: dateStr > todayISO,
        });
    }

    // Chunk cells into rows of 7 (one row per week)
    const rows: (CalCell | null)[][] = [];
    for (let i = 0; i < cells.length; i += 7) {
        const row = cells.slice(i, i + 7);
        // Pad the last row with nulls if it's shorter than 7
        while (row.length < 7) row.push(null);
        rows.push(row);
    }
    return rows;
}
/**
 * Generates a flat array of all days that appear in the calendar view for a given month,
 * including days from previous and next months to fill the 7-day grid (approx 35-42 days).
 */
export function buildMonthDays(year: number, month: number) {
    const days = [];
    const firstDay = new Date(year, month, 1);
    
    // Get the day of the week for the first day (0-6, Sunday is 0)
    // Adjust it to start from Monday (0: Mon, 1: Tue, ..., 6: Sun)
    let firstDow = firstDay.getDay(); 
    firstDow = firstDow === 0 ? 6 : firstDow - 1; 

    // Add days from previous month
    const prevMonthDate = new Date(year, month, 0);
    const prevMonth = prevMonthDate.getMonth();
    const prevYear = prevMonthDate.getFullYear();
    const prevMonthLastDay = prevMonthDate.getDate();

    for (let i = firstDow - 1; i >= 0; i--) {
        const d = prevMonthLastDay - i;
        days.push({
            day: d,
            dateStr: formatToISO(prevYear, prevMonth, d),
            isOutside: true
        });
    }

    // Add current month days
    const daysInMonth = getDaysInMonth(year, month);
    for (let d = 1; d <= daysInMonth; d++) {
        days.push({
            day: d,
            dateStr: formatToISO(year, month, d),
            isOutside: false
        });
    }

    // Add days from next month to fill to multiple of 7
    const remaining = 42 - days.length; 
    const nextMonthDate = new Date(year, month + 1, 1);
    const nextMonth = nextMonthDate.getMonth();
    const nextYear = nextMonthDate.getFullYear();

    for (let d = 1; d <= remaining; d++) {
        days.push({
            day: d,
            dateStr: formatToISO(nextYear, nextMonth, d),
            isOutside: true
        });
    }

    return days;
}


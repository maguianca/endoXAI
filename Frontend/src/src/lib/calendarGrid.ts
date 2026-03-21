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

import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ratingTicks, timeTicks } from '../../src/chart-scale.ts';
import { ErrorBoundary } from '../../src/components/ErrorBoundary.tsx';
import { Change } from '../../src/components/Change.tsx';
import { RatingChart } from '../../src/components/RatingChart.tsx';
import { RecordBar } from '../../src/components/RecordBar.tsx';
import { Select } from '../../src/components/Select.tsx';
import { changeFilter, readFilters } from '../../src/filters.ts';
import { formatPlace, formatRating, formatRecord, formatShare, formatWinRate } from '../../src/format.ts';

describe('Select', () => {
  const options = [{ value: '', label: 'All' }, { value: 'x', label: 'Ex' }];
  it('reports the choice, and does nothing while disabled', async () => {
    const onChange = vi.fn();
    const { rerender } = render(<Select label="Thing" value="" options={options} onChange={onChange} />);
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Thing' }), 'Ex');
    expect(onChange).toHaveBeenCalledExactlyOnceWith('x');
    rerender(<Select label="Thing" value="" options={options} disabled onChange={onChange} />);
    expect(screen.getByRole('combobox', { name: 'Thing' })).toBeDisabled();
    rerender(<Select label="Thing" value="x" options={options} disabled onChange={onChange} />);
    expect(screen.getByText('Thing').parentElement).not.toHaveClass('is-set');
    rerender(<Select label="Thing" value="x" options={options} onChange={onChange} />);
    expect(screen.getByText('Thing').parentElement).toHaveClass('is-set');
  });
  it('still shows a value that is not in the list', () => {
    render(<Select label="Thing" value="odd" options={options} onChange={() => {}} />);
    expect(screen.getByRole('combobox')).toHaveValue('odd');
  });
});

describe('ErrorBoundary', () => {
  it('shows a message with a way out instead of a blank page', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const Broken = () => { throw new Error('boom'); };
    render(<ErrorBoundary><Broken /></ErrorBoundary>);
    expect(screen.getByRole('alert')).toHaveTextContent('Something went wrong on this page.');
    expect(screen.getByRole('button', { name: 'Reload' })).toBeInTheDocument();
    vi.restoreAllMocks();
  });
});

describe('RecordBar', () => {
  it('shows wins, losses and win rate, and fills up to that rate', () => {
    const { container } = render(<RecordBar wins={1281} losses={181} />);
    expect(container).toHaveTextContent('1,281W 181L 88%');
    expect(screen.getByTitle('won')).toHaveTextContent('W');
    expect(Number.parseFloat(container.querySelector<HTMLElement>('.record-fill')!.style.width)).toBeCloseTo(87.62, 2);
  });
  it('shows a dash when there is no record', () => {
    const { container, rerender } = render(<RecordBar wins={null} losses={null} />);
    expect(container).toHaveTextContent(/^–$/);
    rerender(<RecordBar wins={0} losses={0} />);
    expect(container).toHaveTextContent(/^–$/);
  });
});

describe('Change', () => {
  it('says the direction in words as well as colour', () => {
    const { container, rerender } = render(<Change value={34} />);
    expect(container).toHaveTextContent(/^up 34$/);
    rerender(<Change value={-14} />);
    expect(container).toHaveTextContent(/^down 14$/);
    rerender(<Change value={0} />);
    expect(container).toHaveTextContent(/^0$/);
    rerender(<Change value={null} />);
    expect(container).toHaveTextContent(/^–$/);
  });
});

describe('RatingChart', () => {
  it('draws a single event without breaking', () => {
    const { container } = render(<RatingChart series={[{ name: 'A', points: [{ time: 1_700_000_000, rating: 1500, event: 'E' }] }]} />);
    expect(container.innerHTML).not.toContain('NaN');
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
  });
  it('names both lines when there are two', () => {
    const points = [{ time: 1_700_000_000, rating: 1500, event: 'E' }, { time: 1_710_000_000, rating: 1700, event: 'F' }];
    render(<RatingChart series={[{ name: 'A', points }, { name: 'B', points: points.slice(1) }]} />);
    expect(screen.getAllByRole('listitem').map((l) => l.textContent)).toEqual(['A', 'B']);
  });
  it('uses round gridlines that cover the data, and thins out dates that would collide', () => {
    const ticks = ratingTicks(1487, 2913);
    expect(ticks[0]).toBeLessThanOrEqual(1487);
    expect(ticks.at(-1)).toBeGreaterThanOrEqual(2913);
    expect(ticks.every((t) => t % 50 === 0)).toBe(true);
    expect(ratingTicks(1500, 1500)).toEqual([1500, 1550]);
    const at = (y: number, m = 0) => Date.UTC(y, m, 1) / 1000;
    expect(timeTicks(at(2015), at(2026, 6), 20).map((t) => t.label)).toContain('2020');
    expect(timeTicks(at(2015), at(2026, 6), 4).length).toBeLessThanOrEqual(4);
    expect(timeTicks(at(2026), at(2026, 3), 9).map((t) => t.label)).toEqual(['Feb', 'Mar', 'Apr']);
  });
});

describe('filters in the address', () => {
  it('drops choices that no longer apply', () => {
    const start = new URLSearchParams('region=North America&country=US&state=TX&q=a');
    expect(changeFilter(start, 'country', 'CA').toString()).toBe('region=North+America&country=CA&q=a');
    expect(changeFilter(start, 'region', 'Europe').toString()).toBe('region=Europe&q=a');
    expect(changeFilter(new URLSearchParams('status=all'), 'status', 'active').toString()).toBe('');
    expect(readFilters(new URLSearchParams()).status).toBe('active');
  });
});

describe('formatting', () => {
  it('writes places, changes and shares', () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 112, 122].map(formatPlace)).toEqual(['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '112th', '122nd']);
    expect([formatShare(518, 28), formatShare(999, 1), formatShare(1, 999), formatShare(5, 0), formatShare(0, 5)]).toEqual(['95%', '99%', '1%', '100%', '0%']);
    expect(formatWinRate({ wins: 0, losses: 0 })).toBe('–');
    expect(formatWinRate({ wins: 518, losses: 28 })).toBe('94.9%');
    expect(formatRecord({ wins: 1024, losses: 152 })).toBe('1,024–152');
    expect(formatRecord({ wins: null, losses: null })).toBe('–');
    const rated = (rating: number, limit: 'under' | 'over' | null) => formatRating({ rating, addedByHand: { note: null, limit, tournaments: [] } });
    expect([rated(1000, 'under'), rated(3000, 'over'), rated(2500, null), formatRating({ rating: 2908, addedByHand: null })]).toEqual(['<1000', '3000+', '2500', '2908']);
  });
});

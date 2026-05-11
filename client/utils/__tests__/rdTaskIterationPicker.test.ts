import { describe, it, expect } from '@jest/globals';
import type { ProductIteration } from '../../types';
import {
    filterIterationsForSingleCustomer,
    mergeIterationPickerList,
    pickLatestIteration
} from '../rdTaskIterationPicker';

const row = (partial: Partial<ProductIteration> & { id: string; name: string }): ProductIteration =>
    partial as ProductIteration;

describe('rdTaskIterationPicker', () => {
    describe('filterIterationsForSingleCustomer', () => {
        it('keeps iterations with empty customerIds (open to all)', () => {
            const list = [
                row({ id: '1', name: 'A', customerIds: [] }),
                row({ id: '2', name: 'B', customerIds: ['c99'] })
            ];
            const out = filterIterationsForSingleCustomer(list, 'c99');
            expect(out.map((x) => x.id)).toEqual(['1', '2']);
        });

        it('keeps only matching customer', () => {
            const list = [
                row({ id: '1', name: 'A', customerIds: ['c1'] }),
                row({ id: '2', name: 'B', customerIds: ['c2'] })
            ];
            expect(filterIterationsForSingleCustomer(list, 'c1').map((x) => x.id)).toEqual(['1']);
        });
    });

    describe('pickLatestIteration', () => {
        it('sorts by createdAt descending', () => {
            const list = [
                row({ id: 'old', name: 'Old', createdAt: '2020-01-01T00:00:00.000Z' }),
                row({ id: 'new', name: 'New', createdAt: '2025-06-01T00:00:00.000Z' })
            ];
            expect(pickLatestIteration(list)?.id).toBe('new');
        });
    });

    describe('mergeIterationPickerList', () => {
        it('prepends current iteration if missing from filtered', () => {
            const full = [row({ id: 'x', name: 'X' }), row({ id: 'y', name: 'Y' })];
            const filtered = [row({ id: 'y', name: 'Y' })];
            const merged = mergeIterationPickerList(filtered, full, 'x');
            expect(merged.map((m) => m.id)).toEqual(['x', 'y']);
        });
    });
});

import { describe, expect, it } from 'vitest';

import { toFormValues, toPayload } from './resource-form.logic';
import { FieldDef } from './resource.types';

const fields: FieldDef[] = [
  { key: 'code', label: 'Code', type: 'text', required: true, createOnly: true },
  { key: 'value', label: 'Value', type: 'number' },
  { key: 'is_active', label: 'Active', type: 'bool', initial: 'true' },
  {
    key: 'type',
    label: 'Type',
    type: 'select',
    options: [
      { value: 'percent', label: '%' },
      { value: 'fixed', label: '৳' },
    ],
  },
  { key: 'scope_ids', label: 'IDs', type: 'ids' },
  { key: 'tags', label: 'Tags', type: 'tags' },
  { key: 'config', label: 'Config', type: 'json' },
  { key: 'ends_at', label: 'Ends', type: 'datetime' },
];

describe('toFormValues', () => {
  it('uses defaults for a new item', () => {
    const v = toFormValues(fields, null);
    expect(v['is_active']).toBe(true);
    expect(v['code']).toBe('');
  });

  it('stringifies arrays and objects from an existing item', () => {
    const v = toFormValues(fields, {
      code: 'EID10',
      value: '10.00',
      is_active: false,
      scope_ids: [1, 2],
      tags: ['a'],
      config: { limit: 8 },
    });
    expect(v).toMatchObject({
      code: 'EID10',
      value: '10.00',
      is_active: false,
      scope_ids: '1, 2',
      tags: 'a',
    });
    expect(JSON.parse(String(v['config']))).toEqual({ limit: 8 });
  });
});

describe('toPayload', () => {
  const valid = {
    code: ' EID10 ',
    value: '10',
    is_active: true,
    type: 'percent',
    scope_ids: '3, 4',
    tags: 'x, y',
    config: '{"a":1}',
    ends_at: '',
  };

  it('converts typed values', () => {
    const { payload, errors } = toPayload(fields, valid, true);
    expect(errors).toEqual({});
    expect(payload).toEqual({
      code: 'EID10',
      value: 10,
      is_active: true,
      type: 'percent',
      scope_ids: [3, 4],
      tags: ['x', 'y'],
      config: { a: 1 },
      ends_at: null,
    });
  });

  it('skips create-only fields on update', () => {
    expect(toPayload(fields, valid, false).payload).not.toHaveProperty('code');
  });

  it('reports every invalid field', () => {
    const { errors } = toPayload(
      fields,
      {
        ...valid,
        code: '',
        value: 'abc',
        type: 'bogus',
        scope_ids: '1, x',
        config: '{bad',
        ends_at: 'nope',
      },
      true,
    );
    expect(Object.keys(errors).sort()).toEqual([
      'code',
      'config',
      'ends_at',
      'scope_ids',
      'type',
      'value',
    ]);
  });
});

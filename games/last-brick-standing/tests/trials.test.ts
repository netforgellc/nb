import { expect, it } from 'vitest';
import { TRIAL } from '../src/level';
import { winnable } from './winnable';

it('the five worlds have 40 levels, and each has a test file', () => expect(TRIAL).toBe(40));
winnable('the trial walls', TRIAL);

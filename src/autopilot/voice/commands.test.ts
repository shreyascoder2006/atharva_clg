import { describe, expect, it } from 'vitest';

import { interpret, nextSpeed, type VoiceContext } from './commands';

const idle: VoiceContext = { gateOpen: false, running: false, paused: false, briefReady: false, stopPending: false, summaryOpen: false, chips: [] };
const gate: VoiceContext = { ...idle, running: true, gateOpen: true };
const running: VoiceContext = { ...idle, running: true };

describe('voice commands', () => {
  it('treats a long sentence as a shipment description when idle', () => {
    expect(interpret('I want to export 1000 tons of defence equipment to Paris by water', idle)).toMatchObject({ kind: 'describe' });
  });

  it('starts only on a start phrase, not on a description that mentions starting', () => {
    expect(interpret('Start autopilot', { ...idle, briefReady: true }).kind).toBe('start');
    expect(interpret("let's go", { ...idle, briefReady: true }).kind).toBe('start');
    expect(interpret('start shipping 20 tons of rice to Dubai by sea', idle).kind).toBe('describe');
  });

  it('approves, skips and edits only the open gate', () => {
    expect(interpret('Approve and send', gate).kind).toBe('approve');
    expect(interpret('go ahead', gate).kind).toBe('approve');
    expect(interpret('skip this stage', gate).kind).toBe('skip');
    expect(interpret('edit', gate).kind).toBe('edit');
    expect(interpret('approve', running).kind).not.toBe('approve');
  });

  it('never approves everything at once', () => {
    expect(interpret('approve all', gate).kind).toBe('approveAll');
    expect(interpret('send everything', gate).kind).toBe('approveAll');
  });

  it('asks before stopping, and only stops on a yes', () => {
    expect(interpret('stop', running).kind).toBe('stop');
    expect(interpret('yes', { ...running, stopPending: true }).kind).toBe('confirmStop');
    expect(interpret('no keep going', { ...running, stopPending: true }).kind).toBe('cancelStop');
  });

  it('controls the run and its speed', () => {
    expect(interpret('pause', running).kind).toBe('pause');
    expect(interpret('resume', { ...idle, paused: true }).kind).toBe('resume');
    expect(interpret('quarter speed', running)).toEqual({ kind: 'speed', speed: 0.25 });
    expect(interpret('half speed', running)).toEqual({ kind: 'speed', speed: 0.5 });
    expect(interpret('slower', running).kind).toBe('slower');
    expect(nextSpeed(1, -1)).toBe(0.5);
    expect(nextSpeed(0.25, -1)).toBe(0.25);
    expect(nextSpeed(4, 1)).toBe(4);
  });

  it('answers follow-up chips by their labels', () => {
    const chips = ['Vehicles', 'Electronics', 'Containerised', 'Out of gauge', 'No explosives', 'Yes, Class 1', 'FOB', 'CIF'];
    expect(interpret('electronics', { ...idle, chips })).toEqual({ kind: 'answer', chip: 'Electronics' });
    expect(interpret('containerized', { ...idle, chips })).toEqual({ kind: 'answer', chip: 'Containerised' });
    expect(interpret('no explosives', { ...idle, chips })).toEqual({ kind: 'answer', chip: 'No explosives' });
    expect(interpret('C I F', { ...idle, chips }).kind).not.toBe('describe');
  });
});

describe('speech text', () => {
  it('reads units and arrows as words', async () => {
    const { forSpeech } = await import('./speech');
    expect(forSpeech('Plan: 1,000 t, 50 × 20ft. Rajkot → Nhava Sheva (INNSA)')).toBe('Plan: 1,000 tonnes, 50 twenty-foot containers. Rajkot to Nhava Sheva');
  });
});

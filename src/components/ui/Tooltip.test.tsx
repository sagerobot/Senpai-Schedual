/** @vitest-environment happy-dom */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { computeTooltipPosition, Tooltip } from './Tooltip';

describe('computeTooltipPosition', () => {
  const viewport = { width: 1000, height: 800 };
  const tip = { width: 200, height: 80 };

  it('places above the trigger when there is room', () => {
    const trigger = { top: 300, bottom: 324, left: 400, right: 480, width: 80, height: 24 };
    expect(computeTooltipPosition(trigger, tip, viewport, 'center')).toEqual({
      top: 212,
      left: 340,
    });
  });

  it('flips below the trigger when near the top of the viewport', () => {
    const trigger = { top: 20, bottom: 44, left: 400, right: 480, width: 80, height: 24 };
    expect(computeTooltipPosition(trigger, tip, viewport, 'center')).toEqual({
      top: 52,
      left: 340,
    });
  });

  it('clamps horizontally against left and right viewport edges for all alignments', () => {
    const leftEdge = { top: 300, bottom: 324, left: 4, right: 44, width: 40, height: 24 };
    expect(computeTooltipPosition(leftEdge, tip, viewport, 'center').left).toBe(8);
    expect(computeTooltipPosition(leftEdge, tip, viewport, 'end').left).toBe(8);
    expect(computeTooltipPosition(leftEdge, tip, viewport, 'start').left).toBe(8);

    const rightEdge = { top: 300, bottom: 324, left: 950, right: 996, width: 46, height: 24 };
    expect(computeTooltipPosition(rightEdge, tip, viewport, 'center').left).toBe(792);
    expect(computeTooltipPosition(rightEdge, tip, viewport, 'start').left).toBe(792);
    expect(computeTooltipPosition(rightEdge, tip, viewport, 'end').left).toBe(792);
  });
});

describe('Tooltip', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
  });

  it('portals outside overflow-hidden ancestors on hover and closes on mouseleave and Escape', async () => {
    await act(async () => {
      root.render(
        <div data-testid="card" style={{ overflow: 'hidden' }}>
          <Tooltip label="Helpful summary">
            <button type="button">Hover me</button>
          </Tooltip>
        </div>,
      );
    });

    const card = container.querySelector<HTMLDivElement>('[data-testid="card"]')!;
    const button = container.querySelector<HTMLButtonElement>('button')!;
    const wrapper = button.parentElement!;

    expect(document.querySelector('[role="tooltip"]')).toBeNull();
    expect(wrapper.getAttribute('aria-describedby')).toBeNull();

    await act(async () => {
      wrapper.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
    });

    const tip = document.querySelector<HTMLElement>('[role="tooltip"]');
    expect(tip).not.toBeNull();
    expect(tip!.textContent).toBe('Helpful summary');
    expect(card.contains(tip!)).toBe(false);
    expect(document.body.contains(tip!)).toBe(true);
    expect(wrapper.getAttribute('aria-describedby')).toBe(tip!.id);

    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });
    expect(document.querySelector('[role="tooltip"]')).toBeNull();

    await act(async () => {
      button.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    });
    expect(document.querySelector('[role="tooltip"]')).not.toBeNull();

    await act(async () => {
      wrapper.dispatchEvent(new MouseEvent('mouseout', { bubbles: true }));
    });
    expect(document.querySelector('[role="tooltip"]')).toBeNull();
  });
});

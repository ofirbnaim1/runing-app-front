import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

test('Glass components render the design-system classes and accessible semantics', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
  try {
    const glass = await server.ssrLoadModule('/src/app/components/glass/index.ts');
    const render = (component: unknown, props: Record<string, unknown>) =>
      renderToStaticMarkup(createElement(component as never, props as never));

    // StatusBadge: colour follows the status, the label can be overridden.
    const completed = render(glass.StatusBadge, { status: 'completed' });
    assert.match(completed, /class="g-badge g-badge-good"/);
    assert.match(completed, /data-status="completed"/);
    assert.match(completed, />Completed</);
    // A partial run is tagged Completed, in the done colour.
    const partial = render(glass.StatusBadge, { status: 'partial' });
    assert.match(partial, /g-badge-good/);
    assert.match(partial, />Completed</);
    assert.match(render(glass.StatusBadge, { status: 'unplanned' }), /g-badge-neutral[^>]*>Unplanned</);
    assert.match(render(glass.StatusBadge, { status: 'missed', label: 'Done' }), /g-badge-bad[^>]*>Done</);

    // GlassCard variants and padding.
    const card = render(glass.GlassCard, { variant: 'solid', padding: 'lg', as: 'section', children: 'x' });
    assert.match(card, /^<section data-glass-surface="solid" class="g-solid g-card g-pad-lg">x<\/section>$/);
    assert.match(render(glass.GlassCard, { variant: 'tile', children: 'y' }), /class="g-tile g-pad-md"/);

    // Ring exposes a text alternative and draws the arc from the shared geometry.
    const ring = render(glass.Ring, { value: 24.7, max: 45, size: 110, ariaLabel: '24.7 of 45 kilometres', label: '24.7', sub: 'of 45 km' });
    assert.match(ring, /role="img" aria-label="24.7 of 45 kilometres"/);
    assert.match(ring, /stroke-dasharray="172.44 314.16"/);
    assert.match(ring, />of 45 km</);
    assert.doesNotMatch(render(glass.Ring, { value: 0, ariaLabel: 'empty' }), /stroke-dasharray/);

    // ProgressBar is a progressbar with a clamped value.
    const progress = render(glass.ProgressBar, { value: 21, max: 24, label: 'Steps completed', valueLabel: '21/24', tone: 'partial' });
    assert.match(progress, /role="progressbar"/);
    assert.match(progress, /aria-label="Steps completed"/);
    assert.match(progress, /aria-valuenow="87.5"/);
    assert.match(progress, /g-progress g-progress-partial/);
    assert.match(render(glass.ProgressBar, { value: 140, ariaLabel: 'Pace accuracy' }), /width:100%/);

    // SegmentedControl: radio group, one tab stop on the selected option.
    const seg = render(glass.SegmentedControl, {
      ariaLabel: 'Workout status',
      value: 'planned',
      onChange: () => {},
      options: [{ value: 'all', label: 'All' }, { value: 'planned', label: 'Planned' }, { value: 'missed', label: 'Missed' }],
    });
    assert.match(seg, /role="radiogroup" aria-label="Workout status"/);
    assert.equal((seg.match(/role="radio"/g) || []).length, 3);
    assert.match(seg, /aria-checked="true" tabindex="0"[^>]*>Planned</);
    assert.equal((seg.match(/tabindex="-1"/g) || []).length, 2);

    // ChipDock: same semantics inside a glass pill, floating placement opt-in.
    const dock = render(glass.ChipDock, {
      ariaLabel: 'Date range',
      value: 'week',
      onChange: () => {},
      placement: 'floating',
      items: [{ value: 'week', label: 'This week' }, { value: 'month', label: 'October' }],
    });
    assert.match(dock, /class="g-glass g-chips g-dock-floating"/);
    assert.match(dock, /role="radiogroup" aria-label="Date range"/);
    assert.match(dock, /class="g-chip"[^>]*>This week</);
    assert.match(dock, /aria-checked="true"/);

    // HrZoneBar: five named legend rows, h:mm durations, bar summary for screen readers.
    const zones = render(glass.HrZoneBar, { minutes: [48, 125, 54, 33, 11] });
    for (const name of ['Z1 Recovery', 'Z2 Easy', 'Z3 Steady', 'Z4 Threshold', 'Z5 VO2max']) {
      assert.ok(zones.includes(name), name);
    }
    assert.match(zones, />2:05</);
    assert.match(zones, /aria-label="Time in heart-rate zones: Z1 Recovery 0:48 \(18%\)/);
    assert.match(render(glass.HrZoneBar, { minutes: [] }), /no data/);
    // The run screen adds each zone's share of the run after its time; other screens keep the time only.
    assert.doesNotMatch(zones, /hr-zone-percent/);
    const withShare = render(glass.HrZoneBar, { minutes: [48, 125, 54, 33, 11], showPercent: true });
    assert.match(withShare, /data-testid="hr-zone-percent-1"[^>]*><bdi dir="ltr">18%<\/bdi>/);
    const shares = [...withShare.matchAll(/hr-zone-percent-\d"[^>]*><bdi dir="ltr">(\d+)%/g)].map((match) => Number(match[1]));
    assert.equal(shares.length, 5);
    assert.equal(shares.reduce((sum, value) => sum + value, 0), 100);

    // Avatar falls back to initials when there is no image.
    assert.match(render(glass.GlassAvatar, { name: 'Maya Katz' }), /class="g-avatar"[^>]*><span aria-hidden="true">MK<\/span>/);
    assert.match(render(glass.GlassAvatar, { name: 'Maya', imageUrl: 'https://example.com/a.png', size: 'sm' }), /g-avatar g-avatar-sm[\s\S]*<img src="https:\/\/example.com\/a.png" alt="Maya profile"/);

    // StatTile, KeyValueRow, empty and loading states.
    const stat = render(glass.StatTile, { label: 'Distance', value: '11.0', unit: 'km', tone: 'planned' });
    assert.match(stat, /class="g-label truncate">Distance</);
    assert.match(stat, /g-num break-words g-mid text-planned">11.0<span class="g-unit">km<\/span>/);
    assert.match(render(glass.KeyValueRow, { label: 'Pace accuracy', value: '93%' }), />Pace accuracy<[\s\S]*>93%</);
    const empty = render(glass.GlassEmptyState, { title: 'No workouts yet', description: 'Sync Garmin to see runs.' });
    assert.match(empty, /g-glass g-card g-state/);
    assert.match(empty, /<h3 class="g-h3">No workouts yet<\/h3>/);
    assert.match(render(glass.GlassLoadingState, {}), /role="status" aria-live="polite" aria-busy="true"/);

    // Error state: announced, with a Try again button only when it can refetch.
    let retried = 0;
    const failed = render(glass.GlassErrorState, { title: 'Could not load your runs', description: 'Network error', onRetry: () => { retried += 1; } });
    assert.match(failed, /role="alert"/);
    assert.match(failed, /<h3 class="g-h3">Could not load your runs<\/h3>/);
    assert.match(failed, /<button type="button" class="g-btn"[^>]*>[\s\S]*Try again<\/button>/);
    assert.doesNotMatch(render(glass.GlassErrorState, { title: 'x' }), /<button/);
    assert.match(render(glass.GlassErrorState, { title: 'x', onRetry: () => {}, retrying: true }), /disabled=""[^>]*>[\s\S]*Trying again\.\.\./);
    assert.equal(retried, 0);
    assert.match(render(glass.GlassSkeleton, { height: 20 }), /class="g-skeleton" style="height:20px"/);

    // Status glyphs: a different shape per meaning, so status is never colour alone.
    assert.match(render(glass.StatusGlyph, { tone: 'actual' }), /data-glyph="check"/);
    assert.match(render(glass.StatusGlyph, { tone: 'partial' }), /data-glyph="half"/);
    assert.match(render(glass.StatusGlyph, { tone: 'missed' }), /data-glyph="cross"/);
    assert.match(render(glass.StatusGlyph, { tone: 'planned' }), /data-glyph="ring"[\s\S]*var\(--g-status-planned\)/);
    assert.match(render(glass.StatusGlyph, { tone: 'good', title: 'Completed' }), /role="img" aria-label="Completed"/);
    assert.match(render(glass.ToneBadge, { tone: 'actual', children: 'Hit' }), /g-badge g-badge-good/);

    // PageHeader renders a single h1 with optional subtitle and actions.
    const header = render(glass.PageHeader, { title: 'Workouts', subtitle: '142 synced', actions: 'A' });
    assert.equal((header.match(/<h1/g) || []).length, 1);
    assert.match(header, /<h1 class="g-h1 g-page-title break-words">Workouts<\/h1>/);
    assert.match(header, />142 synced</);
  } finally {
    await server.close();
  }
});

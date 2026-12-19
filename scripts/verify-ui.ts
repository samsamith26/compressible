/**
 * End-to-end UI checks with Playwright against a production build.
 *
 * Run: npm run verify:ui   (builds first). Screenshots go to verification/ (gitignored).
 * Set CHROMIUM_PATH to use a pre-installed browser instead of Playwright's download.
 */

import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { chromium, type Browser, type Page } from 'playwright'
import { preview } from 'vite'

const OUT = join(import.meta.dirname, '..', 'verification')
const VIEWPORTS = [
  { name: 'desktop', width: 1280, height: 900 },
  { name: 'mobile', width: 375, height: 812 },
] as const
const SCHEMES = ['light', 'dark'] as const
/** Each calculator (and the inlet's second mode) checked at every width and theme. */
const PAGES = [
  { name: 'isentropic', path: '/?calc=isentropic' },
  { name: 'normal', path: '/?calc=normal' },
  { name: 'oblique', path: '/?calc=oblique' },
  { name: 'inlet', path: '/?calc=inlet' },
  { name: 'inlet-reflect', path: '/?calc=inlet&in.mode=reflect' },
  { name: 'engine', path: '/?calc=engine' },
  { name: 'engine-shock', path: '/?calc=engine&en.pc=3' },
  { name: 'engine-vacuum', path: '/?calc=engine&en.p=lox-lh2&en.of=6&en.pc=206&en.eps=69&en.amb=pa&en.pa=0' },
  { name: 'engine-separated', path: '/?calc=engine&en.eps=60' },
  { name: 'engine-under', path: '/?calc=engine&en.amb=alt&en.alt=20' },
] as const

let failures = 0
function check(ok: boolean, what: string): void {
  console.log(`${ok ? '  ✓' : '  ✗'} ${what}`)
  if (!ok) failures++
}

async function readout(page: Page, label: string): Promise<string> {
  const row = page.locator('dl > div').filter({ has: page.locator('dt', { hasText: label }) }).first()
  return (await row.locator('dd').innerText()).trim()
}

async function openPage(browser: Browser, base: string, path: string, width: number, scheme: 'light' | 'dark') {
  const page = await browser.newPage({ viewport: { width, height: 900 }, colorScheme: scheme })
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await page.goto(base + path)
  await page.waitForLoadState('networkidle')
  return { page, errors }
}

async function layoutChecks(browser: Browser, base: string): Promise<void> {
  console.log('Layout, theme and console errors')
  for (const vp of VIEWPORTS) {
    for (const scheme of SCHEMES) {
      for (const { name: calc, path } of PAGES) {
        const { page, errors } = await openPage(browser, base, path, vp.width, scheme)
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
        const dark = await page.evaluate(() => document.documentElement.classList.contains('dark'))
        check(overflow <= 0, `${calc} ${vp.name} ${scheme}: no horizontal scroll (${overflow}px)`)
        const hiddenTabs = await page.evaluate(() =>
          [...document.querySelectorAll('[role="tab"]')]
            .filter((t) => {
              // The tab strip clips its overflow, so compare against the strip's visible box.
              const list = t.closest('[role="tablist"]')?.getBoundingClientRect()
              const r = t.getBoundingClientRect()
              const left = Math.max(0, list?.left ?? 0)
              const right = Math.min(window.innerWidth, list?.right ?? window.innerWidth)
              return r.left < left - 0.5 || r.right > right + 0.5
            })
            .map((t) => t.textContent ?? ''),
        )
        check(hiddenTabs.length === 0, `${calc} ${vp.name} ${scheme}: every calculator tab is on screen ${hiddenTabs.join(', ')}`)
        check(dark === (scheme === 'dark'), `${calc} ${vp.name} ${scheme}: follows system theme`)
        check(errors.length === 0, `${calc} ${vp.name} ${scheme}: no console errors ${errors.join('; ')}`)
        await page.screenshot({ path: join(OUT, `${calc}-${vp.name}-${scheme}.png`), fullPage: true })
        await page.close()
      }
    }
  }
}

async function behaviourChecks(browser: Browser, base: string): Promise<void> {
  console.log('Behaviour')
  const { page } = await openPage(browser, base, '/?calc=isentropic', 1280, 'light')

  // Live update, no Calculate button.
  const field = page.getByRole('textbox', { name: /^M\b/ })
  await field.fill('3')
  check((await readout(page, 'p/p₀')).startsWith('0.027224'), 'isentropic updates live (M=3 → p/p₀ 0.027224)')
  check((await page.getByRole('button', { name: /calculate/i }).count()) === 0, 'no Calculate button')

  // Inline error, results kept.
  await field.fill('-1')
  check((await field.getAttribute('aria-invalid')) === 'true', 'invalid value marks the field aria-invalid')
  check(await page.getByText(/M must be between 0/).isVisible(), 'physics error message shown inline')
  check((await readout(page, 'p/p₀')).startsWith('0.027224'), 'last valid results stay visible')

  // Keyboard: arrow keys nudge the field, Tab order reaches the chart marker.
  await field.fill('2')
  await field.press('ArrowUp')
  check((await field.inputValue()) === '2.1', 'ArrowUp nudges 2 → 2.1')
  await page.keyboard.press('Tab')
  check((await page.evaluate(() => document.activeElement?.getAttribute('inputmode'))) === 'decimal', 'Tab moves to γ')
  const marker = page.getByRole('slider', { name: 'Mach number' })
  await marker.focus()
  await marker.press('ArrowRight')
  check((await field.inputValue()) === '2.2', 'chart marker responds to ArrowRight')

  // Kind switch converts the value.
  await page.getByRole('combobox', { name: 'Known quantity' }).selectOption('pP0')
  check((await page.getByRole('textbox', { name: /p\/p₀/ }).inputValue()).startsWith('0.0935'), 'switching kind converts M=2.2 to p/p₀')

  // URL round trip.
  const url = page.url()
  await page.reload()
  check((await page.getByRole('textbox', { name: /p\/p₀/ }).inputValue()).startsWith('0.0935'), `state survives reload (${new URL(url).search})`)

  // Theme toggle.
  await page.getByRole('button', { name: /switch to dark theme/i }).click()
  check(await page.evaluate(() => document.documentElement.classList.contains('dark')), 'theme toggle switches to dark')
  await page.close()

  // Oblique: drag the θ-β-M point, keyboard, detachment.
  const ob = await openPage(browser, base, '/?calc=oblique', 1280, 'light')
  const p = ob.page
  const point = p.getByRole('slider', { name: /Wave angle/ })
  const before = await readout(p, 'β')
  // The slider group includes its crosshair lines; grab the dot itself.
  const dot = point.locator('circle').last()
  await dot.scrollIntoViewIfNeeded()
  const box = await dot.boundingBox()
  if (box === null) throw new Error('θ-β-M point not rendered')
  const cx = box.x + box.width / 2
  const cy = box.y + box.height / 2
  await p.mouse.move(cx, cy)
  await p.mouse.down()
  await p.mouse.move(cx + 60, cy - 40, { steps: 8 })
  await p.mouse.up()
  const after = await readout(p, 'β')
  check(after !== before, `dragging the θ-β-M point changes β (${before} → ${after})`)
  check(p.url().includes('ob.v='), 'drag writes the new state to the URL')

  await point.focus()
  const kb = await readout(p, 'β')
  await point.press('Shift+ArrowUp')
  check((await readout(p, 'β')) !== kb, 'θ-β-M point responds to Shift+ArrowUp')

  await p.getByRole('combobox', { name: 'Known quantity' }).selectOption('thetaWeak')
  await p.getByRole('textbox', { name: /θ, weak shock/ }).fill('25')
  check(await p.getByText('Shock detached').isVisible(), 'θ > θmax shows the detached notice')
  check((await p.getByRole('img', { name: /Detached bow shock/ }).count()) === 1, 'wedge diagram draws the bow shock')
  await p.screenshot({ path: join(OUT, 'oblique-detached.png'), fullPage: true })

  await p.getByRole('textbox', { name: /^M₁/ }).fill('0.8')
  check(await p.getByText(/M1 must be/).isVisible(), 'subsonic M₁ error appears on the M₁ field')
  await p.close()
}

async function regionCell(page: Page, region: number, column: number): Promise<string> {
  const row = page.getByRole('table', { name: 'Regions' }).getByRole('row').nth(region)
  return (await row.getByRole('cell').nth(column).innerText()).trim()
}

/** The wall body's thickness in pixels (PAD + BODY in src/features/inlet/shared/frame.ts). */
const WALL_BAND = 36

/**
 * The cowl drawn as a lip in open flow: region 1 fills the drawing's top-left corner and the space
 * just above-left of the lip (no notch, no clipped free stream), and the cowl starts at the lip.
 * At rest it is one wall band thick with its top edge on the drawing's top edge. Mid-drag (the scale
 * frozen) a lowered cowl keeps the full band with open flow above; a raised one stays flush and
 * thins to no less than 8 px.
 */
async function cowlGeometry(page: Page, state: 'rest' | 'raised' | 'lowered'): Promise<{ ok: boolean; detail: string }> {
  return page.evaluate(
    ({ state, band }) => {
      const svg = document.querySelector('svg[aria-label="Reflecting-shock flow field"]')
      // elementFromPoint only sees the viewport; scroll only if needed, so a drag in progress isn't disturbed.
      const r = svg?.getBoundingClientRect()
      if (r !== undefined && (r.top < 0 || r.bottom > window.innerHeight)) svg?.scrollIntoView({ block: 'center' })
      const cowl = svg?.querySelector('[data-wall="cowl"]')
      const lower = svg?.querySelector('[data-wall="lower"]')
      const lip = svg?.querySelector('[aria-label="Cowl height handle"]')
      if (!(svg instanceof SVGSVGElement) || !(cowl instanceof SVGGraphicsElement) || !(lower instanceof SVGGraphicsElement) || !(lip instanceof SVGCircleElement)) {
        return { ok: false, detail: 'drawing not found' }
      }
      const box = svg.getBoundingClientRect()
      const c = cowl.getBBox()
      const left = lower.getBBox().x
      const lipX = lip.cx.baseVal.value
      const lipY = lip.cy.baseVal.value
      // No helper functions in here: tsx's name-keeping wrapper (__name) doesn't exist in the page.
      const corner = document.elementFromPoint(box.left + left + 3, box.top + 3)?.getAttribute('aria-label') ?? '(none)'
      const aboveLip = document.elementFromPoint(box.left + lipX - 12, box.top + Math.max(lipY - 14, 2))?.getAttribute('aria-label') ?? '(none)'
      const ok =
        corner.startsWith('Region 1:') &&
        aboveLip.startsWith('Region 1:') &&
        (state === 'lowered' || Math.abs(c.y) < 0.6) &&
        Math.abs(c.x - lipX) < 0.6 &&
        (state === 'raised' ? c.height >= 7.4 && c.height <= band + 0.6 : Math.abs(c.height - band) < 0.6)
      return { ok, detail: `corner=${corner.slice(0, 9)} aboveLip=${aboveLip.slice(0, 9)} cowlTop=${c.y.toFixed(1)} band=${c.height.toFixed(1)}` }
    },
    { state, band: WALL_BAND },
  )
}

async function inletChecks(browser: Browser, base: string): Promise<void> {
  console.log('Inlet: ramp series')
  const { page: p, errors } = await openPage(browser, base, '/?calc=inlet', 1280, 'light')
  const param = (key: string) => new URL(p.url()).searchParams.get(key)

  // The default example: three 8° ramps beat one 24° shock.
  check((await regionCell(p, 4, 7)) === '0.95595', 'default chain recovers p₀/p₀₁ 0.95595 after three 8° ramps')
  const summary = p.getByRole('table', { name: 'Final state compared' })
  check((await summary.getByRole('row').last().innerText()).includes('0.70341'), 'single 24° shock recovers 0.70341')
  check(await p.getByText(/\+0\.253 recovered/).isVisible(), 'the recovery gained is called out')

  // Hover a region: tooltip with its properties.
  const region2 = p.getByRole('button', { name: /^Region 2:/ })
  await region2.scrollIntoViewIfNeeded()
  await region2.hover({ position: { x: 4, y: 4 }, force: true })
  check(await p.getByRole('tooltip').first().isVisible(), 'hovering a region shows its tooltip')

  // Keyboard reaches the regions and the corners.
  await p.getByRole('textbox', { name: /^M₁/ }).focus()
  const reached = new Set<string>()
  for (let i = 0; i < 40; i++) {
    await p.keyboard.press('Tab')
    reached.add(await p.evaluate(() => document.activeElement?.getAttribute('aria-label')?.split(':')[0] ?? ''))
  }
  check(reached.has('Region 2'), 'Tab reaches the flow-field regions')
  check(reached.has('Ramp 2 corner'), 'Tab reaches the ramp corners')

  // Drag corner 2 with the mouse.
  const corner = p.getByRole('slider', { name: 'Ramp 2 corner' })
  await corner.scrollIntoViewIfNeeded()
  const box = await corner.boundingBox()
  if (box === null) throw new Error('corner not rendered')
  const before = param('in.t')
  await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await p.mouse.down()
  await p.mouse.move(box.x + box.width / 2 + 20, box.y - 30, { steps: 8 })
  await p.mouse.up()
  check(param('in.t') !== before, `dragging corner 2 changes the ramp angles (${before} → ${param('in.t')})`)

  // Add a ramp.
  await p.getByRole('button', { name: 'Add ramp' }).click()
  check((param('in.t') ?? '').split(',').length === 4, 'Add ramp gives four ramps in the URL')
  check(errors.length === 0, `no console errors while editing ${errors.join('; ')}`)
  await p.screenshot({ path: join(OUT, 'inlet-edited.png'), fullPage: true })
  await p.close()

  // Crossing shocks are flagged, not drawn through.
  const crossing = await openPage(browser, base, '/?calc=inlet&in.l=1,1,1', 1280, 'light')
  check(await crossing.page.getByText('Shocks 1 and 2 cross inside the drawing').isVisible(), 'long ramps flag the shock crossing')
  await crossing.page.screenshot({ path: join(OUT, 'inlet-crossing.png'), fullPage: true })
  await crossing.page.close()

  // Detachment mid-chain.
  const detached = await openPage(browser, base, '/?calc=inlet&in.m=2&in.t=15,15,15&in.l=1,1,1', 375, 'dark')
  check(await detached.page.getByText('Shock 2 is detached').isVisible(), 'a detached ramp mid-chain is reported')
  const overflow = await detached.page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  check(overflow <= 0, `detached inlet at 375px has no horizontal scroll (${overflow}px)`)
  await detached.page.screenshot({ path: join(OUT, 'inlet-detached-mobile-dark.png'), fullPage: true })
  await detached.page.close()
}

async function reflectChecks(browser: Browser, base: string): Promise<void> {
  console.log('Inlet: reflecting shocks and mode switching')
  const { page: p, errors } = await openPage(browser, base, '/?calc=inlet&in.t=8,9,10', 1280, 'light')
  const param = (key: string) => new URL(p.url()).searchParams.get(key)

  // Switching modes keeps each mode's inputs; reload restores mode and inputs.
  await p.getByRole('radio', { name: 'Reflecting shocks' }).click()
  check(param('in.mode') === 'reflect', 'choosing Reflecting shocks writes in.mode=reflect')
  check(await p.getByText('Internal compression: the shock bounces inside the duct.').isVisible(), 'reflect mode shows its explanation')
  await p.getByRole('textbox', { name: /^θ/ }).fill('9')
  await p.getByRole('radio', { name: 'Ramp series' }).click()
  check((await p.getByRole('textbox', { name: /ramp 2 angle/ }).inputValue()) === '9', 'ramp inputs survive a switch to reflect mode and back')
  await p.getByRole('radio', { name: 'Reflecting shocks' }).click()
  check((await p.getByRole('textbox', { name: /^θ/ }).inputValue()) === '9', 'reflect inputs survive a switch to ramp mode and back')
  await p.reload()
  await p.waitForLoadState('networkidle')
  check(
    (await p.getByRole('radio', { name: 'Reflecting shocks' }).getAttribute('aria-checked')) === 'true' &&
      (await p.getByRole('textbox', { name: /^θ/ }).inputValue()) === '9',
    'reload restores the mode and its inputs',
  )

  // The default case: the duct ends after three reflections, with no failure anywhere.
  await p.getByRole('textbox', { name: /^θ/ }).fill('10')
  const fieldSvg = p.locator('svg[aria-label="Reflecting-shock flow field"]')
  check(!(await p.getByText(/Chain ends at reflection/).isVisible()), 'reflect default has no chain-end caption line')
  check((await fieldSvg.getByText('Mach reflection (not modeled)').count()) === 0, 'reflect default has no Mach-reflection marker')
  check((await p.getByText(/Regular reflection/i).count()) === 0, 'reflect default shows no failure explanation anywhere')
  check((await regionCell(p, 5, 7)).startsWith('0.912'), 'reflect default recovers p₀/p₀₁ 0.912… after four shocks')
  const exitPanel = p.getByRole('region', { name: /exit state/i })
  check(/leaving the duct, behind shock 4/i.test(await exitPanel.innerText()), 'exit readout reports the flow leaving the duct')
  const rest = await cowlGeometry(p, 'rest')
  check(rest.ok, `cowl is a lip in open flow at rest: no notch, free stream unclipped (${rest.detail})`)

  // Dragging θ up makes the chain fail: the caption line and the marker appear, nothing else.
  const rampHandle = p.getByRole('slider', { name: 'Ramp angle handle' })
  await rampHandle.scrollIntoViewIfNeeded()
  const rb = await rampHandle.boundingBox()
  if (rb === null) throw new Error('ramp handle not rendered')
  await p.mouse.move(rb.x + rb.width / 2, rb.y + rb.height / 2)
  await p.mouse.down()
  await p.mouse.move(rb.x + rb.width / 2, rb.y - 40, { steps: 8 })
  await p.mouse.up()
  const theta = Number(param('rf.t'))
  check(theta > 11, `dragging the ramp handle up raises θ (→ ${theta})`)
  check(await p.getByText(/Chain ends at reflection \d+ \(shock \d+\): Mach reflection \(not modeled\)\./).isVisible(), 'after the drag the caption names the failed reflection')
  check(await fieldSvg.getByText('Mach reflection (not modeled)').isVisible(), 'after the drag the drawing marks the Mach reflection')
  check((await p.getByText(/Regular reflection impossible/i).count()) === 0, 'no Mach-reflection banner')
  const failure = p.getByText('To keep regular reflections, shorten the duct, lower θ, or raise the cowl.')
  check((await failure.count()) === 0, 'the failure explanation is hidden while another shock is selected')
  const shockRadios = p.getByRole('radiogroup', { name: 'Selected shock' }).getByRole('radio')
  await shockRadios.last().click()
  check(await failure.isVisible(), 'selecting the failed reflection shows its explanation in the shock detail')
  const failedDetail = await p.getByRole('region', { name: /shock \d+ detail/i }).innerText()
  check(/incoming M = [\d.]+/.test(failedDetail) && /θmax = [\d.]+°/.test(failedDetail), 'the explanation gives incoming M, θ and θmax')
  await shockRadios.first().click()
  check((await failure.count()) === 0, 'selecting another shock hides the explanation again')
  check(/last regular region/i.test(await exitPanel.innerText()), 'exit readout falls back to the last regular region')
  await p.screenshot({ path: join(OUT, 'inlet-reflect-failed.png'), fullPage: true })
  await p.getByRole('textbox', { name: /^θ/ }).fill('10')

  // Keyboard reaches the three handles.
  await p.getByRole('textbox', { name: /^M₁/ }).focus()
  const reached = new Set<string>()
  for (let i = 0; i < 30; i++) {
    await p.keyboard.press('Tab')
    reached.add(await p.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? ''))
  }
  for (const name of ['Ramp angle handle', 'Cowl height handle', 'Channel end handle']) check(reached.has(name), `Tab reaches the ${name.toLowerCase()}`)

  // Drag the cowl height handle.
  const handle = p.getByRole('slider', { name: 'Cowl height handle' })
  await handle.scrollIntoViewIfNeeded()
  const box = await handle.boundingBox()
  if (box === null) throw new Error('cowl handle not rendered')
  const before = param('rf.h')
  await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await p.mouse.down()
  await p.mouse.move(box.x + box.width / 2, box.y - 30, { steps: 8 })
  const raised = await cowlGeometry(p, 'raised')
  check(raised.ok, `mid-drag (cowl raised): no notch, free stream unclipped (${raised.detail})`)
  await p.mouse.move(box.x + box.width / 2, box.y + 40, { steps: 8 })
  const lowered = await cowlGeometry(p, 'lowered')
  check(lowered.ok, `mid-drag (cowl lowered): cowl keeps its thickness, open flow above (${lowered.detail})`)
  await p.mouse.move(box.x + box.width / 2, box.y - 30, { steps: 8 })
  await p.mouse.up()
  const released = await cowlGeometry(p, 'rest')
  check(released.ok, `after the cowl drag the cowl is flush with the top again (${released.detail})`)
  check(param('rf.h') !== before && Number(param('rf.h')) > 1, `dragging the cowl handle raises H (${before} → ${param('rf.h')})`)
  check(errors.length === 0, `no console errors in reflect mode ${errors.join('; ')}`)
  await p.screenshot({ path: join(OUT, 'inlet-reflect-edited.png'), fullPage: true })
  await p.close()

  // The channel closing at high Mach, on a phone in dark mode.
  const closed = await openPage(browser, base, '/?calc=inlet&in.mode=reflect&rf.m=10&rf.t=5&rf.l=20', 375, 'dark')
  check(await closed.page.getByText(/The walls close in/).isVisible(), 'a closing channel is reported')
  const overflow = await closed.page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  check(overflow <= 0, `closing channel at 375px has no horizontal scroll (${overflow}px)`)
  await closed.page.screenshot({ path: join(OUT, 'inlet-reflect-closed-mobile-dark.png'), fullPage: true })

  // The default duct on a phone: same cowl geometry.
  const phone = await openPage(browser, base, '/?calc=inlet&in.mode=reflect', 375, 'light')
  const small = await cowlGeometry(phone.page, 'rest')
  check(small.ok, `cowl geometry at 375px: no notch, free stream unclipped (${small.detail})`)
  await phone.page.close()
  await closed.page.close()
}

const param = (page: Page, key: string) => page.evaluate((k) => new URLSearchParams(window.location.search).get(k), key)

async function lipBox(page: Page) {
  const handle = page.getByRole('slider', { name: /Nozzle exit lip/ })
  await handle.scrollIntoViewIfNeeded()
  const box = await handle.locator('circle').last().boundingBox()
  if (box === null) throw new Error('no lip handle')
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

async function engineChecks(browser: Browser, base: string): Promise<void> {
  console.log('Engine')
  // The CEA tables load with the Engine tab only.
  const iso = await openPage(browser, base, '/?calc=isentropic', 1280, 'light')
  const loaded = await iso.page.evaluate(() => performance.getEntriesByType('resource').map((r) => r.name))
  check(!loaded.some((n) => /EngineCalculator/.test(n)), 'Engine tab is not loaded with the other tabs')
  await iso.page.getByRole('tab', { name: /Rocket engine|Engine/ }).click()
  await iso.page.getByText('Engine performance').waitFor()
  check(true, 'Engine tab loads on first visit')
  await iso.page.close()

  const { page: p, errors } = await openPage(browser, base, '/?calc=engine', 1280, 'light')
  check(await p.getByText('Over-expanded.').isVisible(), 'default engine is over-expanded at sea level')
  const isp = Number.parseFloat(await readout(p, 'Isp'))
  check(isp >= 280 && isp <= 310, `default (Merlin-like) sea-level Isp in 280–310 s (${isp})`)
  check(await p.getByText(/Ideal-nozzle results run a few percent above real engines/).isVisible(), 'ideal-nozzle note shown')

  // Exit lip: drag up raises ε, mid-drag the lip stays under the pointer (frozen scale).
  await p.getByRole('group', { name: /Nozzle and plume/ }).evaluate((el) => el.scrollIntoView({ block: 'center' }))
  const lip = await lipBox(p)
  await p.mouse.move(lip.x, lip.y)
  await p.mouse.down()
  await p.mouse.move(lip.x, lip.y - 30, { steps: 6 })
  const mid = await lipBox(p)
  check(Math.abs(mid.y - (lip.y - 30)) < 3, `lip follows the pointer mid-drag (Δy ${Math.round(mid.y - (lip.y - 30))} px)`)
  await p.mouse.up()
  const dragged = Number(await param(p, 'en.eps'))
  check(dragged > 16, `dragging the lip up raises ε (16 → ${dragged})`)
  check((await p.getByRole('textbox', { name: /^ε/ }).inputValue()) === String(dragged), 'ε field follows the drag')
  const handle = p.getByRole('slider', { name: /Nozzle exit lip/ })
  await handle.focus()
  await handle.press('ArrowDown')
  check(Number(await param(p, 'en.eps')) < dragged, 'ArrowDown on the lip lowers ε')

  // Inline validation.
  const pc = p.getByRole('textbox', { name: /^pc/ })
  await pc.fill('0')
  check((await pc.getAttribute('aria-invalid')) === 'true', 'invalid pc marks the field')
  check(await p.getByText('pc must be greater than 0 and at most 1000 bar').isVisible(), 'pc error shown inline')
  await pc.fill('500')
  check(await p.getByText(/between 1 and 400 bar \(the CEA table/).isVisible(), 'pc outside the CEA grid is an inline error')

  // Unchoked at 1 bar at sea level; choked in vacuum.
  await pc.fill('1')
  check(await p.getByText('The throat is not choked.', { exact: true }).isVisible(), 'unchoked notice at pc 1 bar, sea level')
  await p.getByRole('radio', { name: 'Pressure' }).click()
  await p.getByRole('textbox', { name: /^pa/ }).fill('0')
  check(!(await p.getByText('The throat is not choked.', { exact: true }).isVisible()), 'notice clears in vacuum')
  check(await p.getByText('Under-expanded.').isVisible(), 'vacuum is under-expanded')

  // Internal shock.
  await p.getByRole('textbox', { name: /^pa/ }).fill('101.325')
  await pc.fill('3')
  check(await p.getByText('Normal shock inside the nozzle.').isVisible(), 'pc 3 bar at sea level puts a normal shock in the nozzle')
  check((await p.locator('svg text', { hasText: 'normal shock' }).count()) >= 2, 'shock drawn in the nozzle and the pressure chart')

  // Altitude raises Isp; the solid hides O/F.
  await pc.fill('100')
  await p.getByRole('radio', { name: 'Altitude' }).click()
  await p.getByRole('textbox', { name: /^h/ }).fill('20')
  check(Number.parseFloat(await readout(p, 'Isp')) > isp, 'Isp rises at 20 km')
  await p.getByRole('combobox', { name: 'Propellant' }).selectOption('apcp')
  check((await p.getByRole('textbox', { name: /^O\/F/ }).count()) === 0, 'solid propellant has no O/F field')
  check(errors.length === 0, `no console errors during engine checks ${errors.join('; ')}`)
  await p.screenshot({ path: join(OUT, 'engine-after-checks.png'), fullPage: true })
  await p.close()

  // Phone: the lip and its label stay inside the drawing.
  const phone = await openPage(browser, base, '/?calc=engine', 375, 'light')
  const svg = await phone.page.getByRole('group', { name: /Nozzle and plume/ }).boundingBox()
  const plip = await lipBox(phone.page)
  check(svg !== null && plip.x < svg.x + svg.width - 40, 'lip handle and label fit the drawing at 375px')
  await phone.page.close()
}

const FLOW_VIEW = 'svg[data-kind]'

/** Shape checks on the combined nozzle and plume drawing, run in the page. */
async function flowShape(page: Page) {
  return page.evaluate((sel) => {
    const svg = document.querySelector(sel)
    if (!(svg instanceof SVGSVGElement)) return null
    // No named inner functions here: tsx would wrap them in a helper the page does not have.
    const bySide = ['1', '-1'].map((side) =>
      [...svg.querySelectorAll(`[data-cell][data-side="${side}"]`)].map((p) => {
        const parts = (p.getAttribute('d') ?? '').slice(1).split('L')
        return [parts[0] ?? '', parts.at(-1) ?? '']
      }),
    )
    const connected = bySide.every((ends) => ends.every((e, k, all) => k === 0 || e[0] === all[k - 1]?.[1]))
    const upper = svg.querySelector('[data-boundary="upper"]')
    let worstGap = 0
    if (upper instanceof SVGPathElement) {
      const len = upper.getTotalLength()
      const samples = Array.from({ length: Math.ceil(len * 2) + 1 }, (_, k) => upper.getPointAtLength(k / 2))
      for (const v of (svg.dataset['reflections'] ?? '').split(';').filter(Boolean)) {
        const [x, y, tol] = v.split(',').map(Number)
        const gap = Math.min(...samples.map((p) => Math.hypot(p.x - (x ?? 0), p.y - (y ?? 0)))) - (tol ?? 0)
        worstGap = Math.max(worstGap, gap)
      }
    }
    const lip = svg.querySelector('[data-lip] circle')
    return {
      kind: svg.dataset['kind'] ?? '',
      cells: bySide[0]?.length ?? 0,
      connected,
      worstGap,
      reflections: (svg.dataset['reflections'] ?? '').split(';').filter(Boolean).length,
      machDisk: svg.querySelector('[data-mach-disk]') !== null,
      originX: Number(svg.dataset['jetOrigin']?.split(',')[0]),
      lipX: Number(lip?.getAttribute('cx')),
      animating: svg.dataset['animating'] === 'true',
    }
  }, FLOW_VIEW)
}

/** Positions of the particles and the boundary, to tell whether anything moved. */
const motionSnapshot = (page: Page) =>
  page.evaluate(
    (sel) =>
      [...document.querySelectorAll(`${sel} [data-particles] line, ${sel} [data-boundary]`)]
        .map((e) => ['x1', 'y1', 'x2', 'y2', 'd'].map((a) => e.getAttribute(a) ?? '').join(','))
        .join('|'),
    FLOW_VIEW,
  )

async function flowViewChecks(browser: Browser, base: string): Promise<void> {
  console.log('Engine: nozzle and plume')
  const cases = [
    { name: 'over-expanded (default)', q: '', kind: 'overexpanded', cells: true, inside: false },
    { name: 'under-expanded (20 km)', q: '&en.amb=alt&en.alt=20', kind: 'underexpanded', cells: true, inside: false },
    { name: 'separated (ε 60)', q: '&en.eps=60', kind: 'separated', cells: true, inside: true },
    { name: 'internal shock (pc 3)', q: '&en.pc=3', kind: 'internalShock', cells: false, inside: true },
    { name: 'vacuum', q: '&en.amb=pa&en.pa=0', kind: 'vacuum', cells: false, inside: false },
  ]
  for (const [width, scheme] of [[1280, 'light'], [375, 'dark']] as const) {
    for (const c of cases) {
      const { page, errors } = await openPage(browser, base, `/?calc=engine${c.q}`, width, scheme)
      await page.locator(FLOW_VIEW).scrollIntoViewIfNeeded()
      const s = await flowShape(page)
      const at = `${c.name} ${width} ${scheme}`
      check(s?.kind === c.kind, `${at}: drawn as ${c.kind} (${s?.kind})`)
      if (c.cells) {
        check((s?.cells ?? 0) > 1 && s?.connected === true, `${at}: diamond lines connect end to end (${s?.cells} cells)`)
        check((s?.reflections ?? 0) > 1 && (s?.worstGap ?? 99) <= 1, `${at}: every reflection touches the jet boundary (worst gap ${s?.worstGap.toFixed(2)} px)`)
      } else {
        check(s?.cells === 0, `${at}: no shock cells`)
      }
      if (c.inside) check((s?.originX ?? 0) < (s?.lipX ?? 0) - 4, `${at}: jet starts inside the nozzle (${s?.originX?.toFixed(0)} < lip ${s?.lipX?.toFixed(0)})`)
      else if (c.kind !== 'vacuum') check(Math.abs((s?.originX ?? 0) - (s?.lipX ?? 0)) < 1, `${at}: jet starts at the lip`)
      if (c.kind === 'separated') check(s?.machDisk === true, `${at}: strong over-expansion draws a Mach disk`)
      check(errors.length === 0, `${at}: no console errors ${errors.join('; ')}`)
      await page.close()
    }
  }

  // Ideal: set pa to the exit pressure.
  const ideal = await openPage(browser, base, '/?calc=engine', 1280, 'light')
  const peRow = ideal.page.locator('dl > div').filter({ has: ideal.page.locator('dt[title="exit pressure"]') }).first()
  const pe = Number.parseFloat(await peRow.locator('dd').innerText())
  await ideal.page.goto(`${base}/?calc=engine&en.amb=pa&en.pa=${pe}`)
  await ideal.page.locator(FLOW_VIEW).waitFor()
  const si = await flowShape(ideal.page)
  check(si?.kind === 'ideal' && si.cells === 0, `ideal (pa = pe = ${pe} kPa): straight jet, no shock cells (${si?.kind})`)
  await ideal.page.close()

  // Motion: runs on screen, pauses off screen, and is static under reduced motion.
  const moving = await openPage(browser, base, '/?calc=engine', 1280, 'light')
  await moving.page.locator(FLOW_VIEW).scrollIntoViewIfNeeded()
  await moving.page.waitForTimeout(300)
  const m0 = await motionSnapshot(moving.page)
  await moving.page.waitForTimeout(400)
  check((await flowShape(moving.page))?.animating === true && (await motionSnapshot(moving.page)) !== m0, 'particles and boundary move while on screen')
  const diamonds0 = await moving.page.locator(`${FLOW_VIEW} [data-cell]`).evaluateAll((ps) => ps.map((p) => p.getAttribute('d')).join('|'))
  await moving.page.waitForTimeout(300)
  const diamonds1 = await moving.page.locator(`${FLOW_VIEW} [data-cell]`).evaluateAll((ps) => ps.map((p) => p.getAttribute('d')).join('|'))
  check(diamonds0 === diamonds1, 'shock diamonds stay put while the flow moves')
  await moving.page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
  await moving.page.waitForTimeout(300)
  const off = await motionSnapshot(moving.page)
  await moving.page.waitForTimeout(300)
  check((await flowShape(moving.page))?.animating === false && (await motionSnapshot(moving.page)) === off, 'animation pauses off screen')
  await moving.page.close()

  // Unchoked: no plume, but the subsonic flow in the nozzle still moves (nothing masks it).
  const sub = await openPage(browser, base, '/?calc=engine&en.pc=1', 1280, 'light')
  await sub.page.locator(FLOW_VIEW).scrollIntoViewIfNeeded()
  const visibleDots = await sub.page.locator(`${FLOW_VIEW} [data-particles]`).evaluate((g) => g.closest('[mask]') === null && g.querySelectorAll('line').length > 0)
  const u0 = await motionSnapshot(sub.page)
  await sub.page.waitForTimeout(400)
  check(visibleDots && (await motionSnapshot(sub.page)) !== u0, 'unchoked nozzle: particles are visible and moving')
  await sub.page.close()

  for (const width of [1280, 375]) {
    const ctx = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: 'reduce' })
    const still = await ctx.newPage()
    await still.goto(`${base}/?calc=engine`)
    await still.locator(FLOW_VIEW).scrollIntoViewIfNeeded()
    const r0 = await motionSnapshot(still)
    await still.waitForTimeout(500)
    check((await flowShape(still))?.animating === false && (await motionSnapshot(still)) === r0, `reduced motion ${width}px: nothing moves`)
    await ctx.close()
  }
}

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true })
  const server = await preview({ preview: { port: 4174, strictPort: true }, logLevel: 'warn' })
  const base = 'http://localhost:4174'
  const executablePath = process.env['CHROMIUM_PATH']
  const browser = await chromium.launch(executablePath === undefined ? {} : { executablePath })
  try {
    await layoutChecks(browser, base)
    await behaviourChecks(browser, base)
    await inletChecks(browser, base)
    await reflectChecks(browser, base)
    await engineChecks(browser, base)
    await flowViewChecks(browser, base)
  } finally {
    await browser.close()
    await server.close()
  }
  console.log(failures === 0 ? '\nAll UI checks passed.' : `\n${failures} UI check(s) failed.`)
  process.exit(failures === 0 ? 0 : 1)
}

await main()

import { test, expect } from "@playwright/test";
import { mkdir } from "node:fs/promises";
test.beforeEach(async ({ page }) => {
  page.__errors = [];
  page.on("pageerror", (e) => page.__errors.push(e.message));
});
test.afterEach(async ({ page }) => {
  expect(page.__errors).toEqual([]);
});
const password = process.env.ADMIN_PASSWORD || "local-smoke-test-password";
test("guest completes seven questions and D1 contains the response", async ({
  page,
  request,
}) => {
  const guestRequests = [];
  page.on("request", (r) => {
    if (new URL(r.url()).pathname.startsWith("/api/"))
      guestRequests.push(r.url());
  });
  await mkdir("screenshots", { recursive: true });
  await page.goto("/?e=rimari_first");
  await page.locator("#grab").click();
  await page.locator("#name").fill("Smoke Guest");
  const email = `smoke${Date.now()}@example.com`;
  await page.locator("#email").fill(email);
  await page.waitForTimeout(600);
  await page.screenshot({ path: "screenshots/guest-welcome.png" });
  await page.getByRole("button", { name: "Submit", exact: true }).click();
  await expect(page.locator("#survey")).toBeVisible();
  await page.locator(".opt").first().click();
  await page.screenshot({ path: "screenshots/guest-question.png" });
  for (let i = 0; i < 7; i++) {
    if (i > 0) await page.locator(".opt").first().click();
    await page.locator("#next").click();
  }
  await expect(page.locator("#done")).toBeVisible();
  await expect(page.locator("#thx")).toHaveText("Thank you, Smoke.");
  await page.screenshot({ path: "screenshots/guest-thank-you.png" });
  await page.getByRole('button',{name:'Request Rimari Near Me',exact:true}).click();
  await page.getByRole('button',{name:'Restaurant',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Please provide business name and city'})).toBeVisible();
  await page.getByLabel('Business name',{exact:true}).fill('Beso');
  await page.getByLabel('City',{exact:true}).fill('Atlanta');
  await page.screenshot({path:'screenshots/request-rimari.png'});
  let lostRequestAck=false;
  await page.route('**/api/stock-requests',async route=>{
    if(!lostRequestAck){lostRequestAck=true;await route.fetch();await route.fulfill({status:503,json:{error:'Lost acknowledgement'}});}
    else await route.continue();
  });
  await page.getByRole('button',{name:'Send Request',exact:true}).click();
  await expect(page.locator('#requestRimariStatus')).toContainText('Please try again');
  await page.getByRole('button',{name:'Send Request',exact:true}).click();
  await expect(page.locator('#requestRimariStatus')).toHaveText('Thanks! We’ll share your request with Rimari.');
  await request.post("/api/admin/login", { data: { password } });
  await expect
    .poll(async () => {
      const r = await request.get("/api/admin/responses?event=rimari_first");
      const d = await r.json();
      return d.rows?.find((x) => x.email === email)?.completed;
    })
    .toBe(true);
  const rows = await (
    await request.get("/api/admin/responses?event=rimari_first")
  ).json();
  const requests=await (await request.get('/api/admin/stock-requests?event=rimari_first')).json();
  expect(requests.filter(r=>r.business_name==='Beso'&&r.city==='Atlanta')).toHaveLength(1);
  const row = rows.rows.find((x) => x.email === email);
  expect(Object.keys(row.answers)).toHaveLength(7);
  expect(row.edit_token).toBeUndefined();
  expect(guestRequests.length).toBeLessThanOrEqual(14);
  const denied = await request.patch("/api/responses/" + row.rid, {
    data: { edit_token: "wrong", name: "Tampered" },
  });
  expect(denied.status()).toBe(403);
});
test("admin login, dashboard, event card, downloads, and logout", async ({
  page, request,
}) => {
  await request.post('/api/responses', {data:{event_id:'rimari_first',name:'Dashboard Test',email:'dashboard@example.com'}});
  await page.goto("/admin");
  await expect(
    page.getByRole("button", { name: "Sign In", exact: true }),
  ).toBeVisible();
  await page.locator("#password").fill(password);
  await page.getByRole("button", { name: "Sign In", exact: true }).click();
  await expect(page.locator("#report")).toBeVisible();
  await expect(page.locator("#rpTitle")).not.toBeEmpty();
  await expect(page.locator('.stock-request-card')).toBeVisible();
  await page.request.post('/api/admin/events',{data:{id:'event_menu_test',name:'Second tasting',date:'2026-11-30',venue:'Atlanta'}});
  await page.getByRole('button',{name:'Refresh',exact:true}).click();
  await expect(page.locator('#rpEventPicker')).toBeVisible();
  await expect(page.locator('#rpEventPicker span')).toHaveText('View Events');
  await page.getByLabel('View Events',{exact:true}).selectOption('event_menu_test');
  await expect(page.locator('#rpTitle')).toHaveText('Second tasting');
  await expect(page.locator('#rpEvent')).toHaveValue('event_menu_test');
  await page.getByLabel('View Events',{exact:true}).selectOption('rimari_first');

  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.screenshot({ path: "screenshots/dashboard.png", fullPage: true });
  const qrDownload = page.waitForEvent("download");
  await page.getByRole("button", {name:"Save Image", exact:true}).click();
  expect((await qrDownload).suggestedFilename()).toMatch(/\.png$/);
  const cardPage = page.waitForEvent("popup");
  await page.getByRole("button", {name:"Create QR Code", exact:true}).click();
  const openedCard = await cardPage;
  await expect(openedCard.locator(".tent")).toBeVisible();
  expect(openedCard.url()).toContain("e=rimari_first");
  await expect(openedCard.getByRole('button',{name:'Share QR Code',exact:true})).toBeEnabled();
  const printSize = await openedCard.getByRole('button',{name:'Print QR Code',exact:true}).boundingBox();
  const shareSize = await openedCard.getByRole('button',{name:'Share QR Code',exact:true}).boundingBox();
  expect(shareSize.width).toBe(printSize.width);
  expect(shareSize.height).toBe(printSize.height);
  expect(shareSize.y).toBe(printSize.y);
  await openedCard.evaluate(() => Object.defineProperty(navigator,'canShare',{configurable:true,value:()=>false}));
  const signDownload = openedCard.waitForEvent('download');
  await openedCard.getByRole('button',{name:'Share QR Code',exact:true}).click();
  const sign = await signDownload;
  expect(sign.suggestedFilename()).toBe('rimari-qr-code.png');
  await sign.saveAs('screenshots/shared-qr-code.png');
  await openedCard.evaluate(() => {
    Object.defineProperty(navigator,'canShare',{configurable:true,value:()=>true});
    Object.defineProperty(navigator,'share',{configurable:true,value:async ({files})=>{window.sharedSign={name:files[0].name,type:files[0].type,size:files[0].size};}});
  });
  await openedCard.getByRole('button',{name:'Share QR Code',exact:true}).click();
  await expect.poll(()=>openedCard.evaluate(()=>window.sharedSign?.type)).toBe('image/png');
  expect(await openedCard.evaluate(()=>window.sharedSign.size)).toBeGreaterThan(1000);
  await openedCard.close();
  await expect(page.locator("#rpSampleBtn")).toHaveCount(0);
  for (const width of [320,390,430]) {
    await page.setViewportSize({width,height:844});
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    const report = await page.locator('#report').boundingBox();
    expect(report.x).toBeGreaterThanOrEqual(20);
    expect(report.x + report.width).toBeLessThanOrEqual(width - 20);
    const edit = await page.locator('#rpEditBtn').boundingBox();
    const csv = await page.locator('#rpCsvBtn').boundingBox();
    expect(Math.abs(edit.y-csv.y)).toBeLessThan(2);
    await expect(page.locator('#rpEditBtn')).toHaveText('Edit Event');
    const buttons = await page.locator('.qrcard .btnrow button').evaluateAll(nodes => nodes.map(n => ({top:n.getBoundingClientRect().top,right:n.getBoundingClientRect().right})));
    expect(buttons).toHaveLength(3);
    expect(Math.max(...buttons.map(b=>b.top))-Math.min(...buttons.map(b=>b.top))).toBeLessThan(2);
    expect(Math.max(...buttons.map(b=>b.right))).toBeLessThanOrEqual(width);
  }
  const refreshed = page.waitForResponse(r => r.url().includes('/api/admin/responses') && r.status() === 200);
  await page.getByRole('button',{name:'Refresh',exact:true}).click();
  await refreshed;
  await expect(page.getByRole('button',{name:'Refresh',exact:true})).toBeEnabled();
  await page.evaluate(() => window.scrollTo(0,0));
  const pulled = page.waitForResponse(r => r.url().includes('/api/admin/responses') && r.status() === 200);
  await page.locator('#rpTitle').dispatchEvent('touchstart',{touches:[{identifier:1,clientX:100,clientY:100}]});
  await page.locator('#rpTitle').dispatchEvent('touchmove',{touches:[{identifier:1,clientX:100,clientY:200}]});
  await expect(page.getByRole('status').filter({hasText:'Release to refresh'})).toBeVisible();
  await page.locator('#rpTitle').dispatchEvent('touchend',{touches:[]});
  await pulled;
  await expect(page.getByRole('button',{name:'Refresh',exact:true})).toBeEnabled();
  await page.setViewportSize({width:430,height:932});
  await page.screenshot({path:'screenshots/dashboard-mobile-actions.png',fullPage:true});
  await expect(page.locator("#rpCsvBtn")).toBeVisible();
  const csv = page.waitForEvent("download");
  await page.locator("#rpCsvBtn").click();
  expect((await csv).suggestedFilename()).toMatch(/\.csv$/);
  await page.locator("#rpPresentBtn").click();
  await expect(page.locator("#deckStage")).toBeVisible();
  await expect(page.locator('#deckScale .dk-brand-mark path').first()).toBeAttached();
  await page.locator('#deckScale .dk-slide').screenshot({path:'screenshots/slides-branding.png'});
  const slides = page.waitForEvent("download");
  await page.setViewportSize({width:1440,height:1000});await page.locator("#deckDl").click();
  expect((await slides).suggestedFilename()).toMatch(/\.pdf$/);
  await page.evaluate(() => {
    Object.defineProperty(navigator, "canShare", { configurable: true, value: () => true });
    Object.defineProperty(navigator, "share", { configurable: true, value: async ({files}) => { window.sharedDeck = {name: files[0].name, type: files[0].type}; } });
  });
  await page.locator("#deckShare").click();
  await expect.poll(() => page.evaluate(() => window.sharedDeck?.name)).toMatch(/_insights\.pdf$/);
  expect(await page.evaluate(() => window.sharedDeck.type)).toBe("application/pdf");
  await page.evaluate(() => Object.defineProperty(navigator, "canShare", { configurable: true, value: () => false }));
  const sharedDownload = page.waitForEvent("download");
  await page.locator("#deckShare").click();
  expect((await sharedDownload).suggestedFilename()).toMatch(/_insights\.pdf$/);
  await page.goto("/admin/card");
  await expect(page.locator(".tent")).toBeVisible();
  expect(await page.locator("#qr").evaluate((c) => c.width)).toBeGreaterThan(
    20,
  );
  await page.locator("#logout").click();
  await expect(page.locator("#login")).toBeVisible();
});
for (const width of [320, 430])
  for (const colorScheme of ["light", "dark"])
    test(`responsive ${width} ${colorScheme}`, async ({ page }) => {
      await page.setViewportSize({ width, height: width === 320 ? 568 : 932 });
      await page.emulateMedia({ colorScheme });
      await page.goto("/");
      await page.locator("#grab").click();
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      await expect(
        page.getByRole("button", { name: "Submit", exact: true }),
      ).toBeVisible();
    });
test("API rejects malformed data, cross origin writes and public admin reads", async ({
  request,
}) => {
  expect((await request.get("/api/admin/responses")).status()).toBe(401);
  expect(
    (
      await request.post("/api/responses", {
        data: { event_id: "rimari_first", name: "A", email: "invalid" },
      })
    ).status(),
  ).toBe(400);
  expect(
    (
      await request.post("/api/responses", {
        data: {
          event_id: "rimari_first",
          name: "A",
          email: "a@example.com",
          website: "spam",
        },
      })
    ).status(),
  ).toBe(400);
  expect(
    (
      await request.post("/api/responses", {
        headers: { Origin: "https://example.org" },
        data: {},
      })
    ).status(),
  ).toBe(403);
  expect(
    (
      await request.post("/api/responses", {
        data: {
          event_id: "rimari_first",
          name: "A",
          email: "a@example.com",
          other: "x".repeat(20000),
        },
      })
    ).status(),
  ).toBe(413);
});
test("retry recovers a saved POST whose acknowledgement was lost", async ({
  page,
  request,
}) => {
  let lost = false;
  await page.route("**/api/responses", async (route) => {
    if (route.request().method() === "POST" && !lost) {
      lost = true;
      await route.fetch();
      await route.fulfill({
        status: 503,
        contentType: "application/json",
        body: '{"error":"simulated lost acknowledgement"}',
      });
    } else await route.continue();
  });
  await page.goto("/?e=rimari_first");
  await page.locator("#grab").click();
  await page.locator("#name").fill("Retry Guest");
  const email = `retry${Date.now()}@example.com`;
  await page.locator("#email").fill(email);
  await page.getByRole("button", { name: "Submit", exact: true }).click();
  await expect(page.locator("#survey")).toBeVisible();
  for (let i = 0; i < 7; i++) {
    await page.locator(".opt").first().click();
    await page.locator("#next").click();
  }
  await expect(page.locator("#done")).toBeVisible();
  expect(
    (await request.post("/api/admin/login", { data: { password } })).ok(),
  ).toBe(true);
  await expect
    .poll(
      async () => {
        const data = await (await request.get("/api/admin/responses")).json();
        return data.rows?.filter((x) => x.email === email && x.completed)
          .length;
      },
      { timeout: 15000 },
    )
    .toBe(1);
});
test("edit token merges answers and multiple click targets without regressions", async ({
  request,
}) => {
  const created = await request.post("/api/responses", {
    data: {
      event_id: "rimari_first",
      name: "API Guest",
      email: "api@example.com",
    },
  });
  expect(created.status()).toBe(201);
  const credentials = await created.json();
  expect(
    (
      await request.patch("/api/responses/" + credentials.rid, {
        data: {
          edit_token: credentials.edit_token,
          answers: { favorite_cocktail: "Margarita" },
          clicks: { instagram: 2, rimari_shop: 1 },
        },
      })
    ).ok(),
  ).toBe(true);
  expect(
    (
      await request.patch("/api/responses/" + credentials.rid, {
        data: {
          edit_token: credentials.edit_token,
          answers: { favorite_expression: "Blanco" },
          clicks: { instagram: 1 },
        },
      })
    ).ok(),
  ).toBe(true);
  expect(
    (
      await request.patch("/api/responses/" + credentials.rid, {
        data: { edit_token: credentials.edit_token, completed: true },
      })
    ).status(),
  ).toBe(400);
  await request.post("/api/admin/login", { data: { password } });
  const data = await (await request.get("/api/admin/responses")).json();
  const saved = data.rows.find((x) => x.rid === credentials.rid);
  expect(saved.clicks).toEqual({ instagram: 2, rimari_shop: 1 });
  expect(saved.answers).toEqual({
    favorite_cocktail: "Margarita",
    favorite_expression: "Blanco",
  });
});

test("opening logo shares the current survey event without submitting a guest", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route('**/api/events/rimari_first', route => route.fulfill({ json: {id: 'rimari_first', name: 'Rimari Tasting', venue: 'Atlanta', date: '2026-11-29'} }));
  await page.goto('/?e=rimari_first&n=Rimari%20Tasting&v=Atlanta');
  await expect(page.locator('#surveyShare')).not.toBeVisible();
  await page.getByRole('button', { name: 'Share this survey', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  const link = await page.locator('#surveyShareLink').getAttribute('href');
  expect(new URL(link).searchParams.get('e')).toBe('rimari_first');
  expect(new URL(link).searchParams.get('n')).toBe('Rimari Tasting');
  expect(new URL(link).searchParams.get('v')).toBe('Atlanta');
  expect(await page.locator('#surveyShareQR').evaluate(c => c.width)).toBeGreaterThan(200);
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save QR Code', exact: true }).click();
  expect((await download).suggestedFilename()).toBe('rimari-survey-qr.png');
  await page.screenshot({ path: 'screenshots/survey-share.png' });
  await page.getByRole('button', { name: 'Close survey sharing', exact: true }).click();
  await expect(page.getByRole('dialog')).not.toBeVisible();
  await expect(page.locator('#surveyShareTrigger')).toBeFocused();
  await page.locator('#surveyShareTrigger').press('Enter');
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).not.toBeVisible();
});

test('rep can present results while raw survey results omit contacts and event changes remain blocked', async ({ page, request }) => {
  await request.post('/api/responses', { data: {event_id:'rimari_first',name:'Private Viewer Test',email:'private-viewer@example.com',phone:'4045550100'} });
  const login = await request.post('/api/admin/login', { data: { password: process.env.VIEWER_PASSWORD || 'local-viewer-test-password' } });
  expect(login.ok()).toBe(true);
  expect(await (await request.get('/api/admin/session')).json()).toEqual({admin:false,role:'viewer'});
  const rows = (await (await request.get('/api/admin/responses')).json()).rows;
  expect(rows.length).toBeGreaterThan(0);
  for (const row of rows) {
    for (const field of ['name','email','phone','venue','other']) expect(row[field]).toBeUndefined();
  }
  expect(JSON.stringify(rows)).not.toContain('private-viewer@example.com');
  expect((await request.post('/api/admin/events',{data:{id:'viewer_bad',name:'Unauthorized'}})).status()).toBe(403);
  expect((await request.put('/api/admin/config',{data:{current_event:'rimari_first'}})).status()).toBe(403);
  const cookie = (await request.storageState()).cookies.find(c => c.name === 'rimari_session');
  expect(cookie).toBeTruthy();
  const forged = cookie.value.replace(':viewer:', ':admin:');
  expect((await request.get('/api/admin/session',{headers:{Cookie:'rimari_session='+forged}})).status()).toBe(401);
  await page.goto('/admin');
  await page.locator('#password').fill(process.env.VIEWER_PASSWORD || 'local-viewer-test-password');
  await page.getByRole('button',{name:'Sign In',exact:true}).click();
  await expect(page.getByText('Rep Access',{exact:true})).toBeVisible();
  await expect(page.locator('#rpEditBtn')).toBeHidden();
  await expect(page.locator('#rpCsvBtn')).toBeVisible();
  const csvDownload=page.waitForEvent('download');
  await page.locator('#rpCsvBtn').click();
  expect((await csvDownload).suggestedFilename()).toMatch(/_guests\.csv$/);
  await expect(page.getByRole('searchbox',{name:'Search guests'})).toHaveCount(0);
  await expect(page.locator('#rpPresentBtn')).toBeVisible();
  await page.locator('#rpPresentBtn').click();
  await expect(page.locator('#deckShare')).toBeVisible();
  const download = page.waitForEvent('download');
  await page.setViewportSize({width:1440,height:1000});await page.locator('#deckDl').click();
  expect((await download).suggestedFilename()).toMatch(/_insights\.pdf$/);
  await page.locator('#deckClose').click();
  await page.locator('#logout').click();
  await expect(page.locator('#login')).toBeVisible();
});

test('business requests require valid details and remain private to dashboard sessions',async({request})=>{
  expect((await request.get('/api/admin/stock-requests')).status()).toBe(401);
  const data={event_id:'rimari_first',submission_key:'stockvalidationtest',category:'bar',business_name:'Test Bar',city:'Atlanta'};
  for(const patch of [{city:''},{business_name:''},{category:'other'},{event_id:'missing_event'},{website:'spam'}]) {
    const result=await request.post('/api/stock-requests',{data:{...data,...patch}});
    expect([400,404]).toContain(result.status());
  }
  await request.post('/api/admin/login',{data:{password:process.env.VIEWER_PASSWORD||'local-viewer-test-password'}});
  expect((await request.get('/api/admin/stock-requests')).status()).toBe(200);
  expect((await request.post('/api/admin/stock-requests',{data})).status()).toBe(403);
});

test('successful sign-ins do not consume the failed-password allowance', async ({request}) => {
  for (let i=0;i<12;i++) {
    expect((await request.post('/api/admin/login',{data:{password}})).status()).toBe(200);
  }
  for (let i=0;i<10;i++) {
    expect((await request.post('/api/admin/login',{data:{password:'wrong-password'}})).status()).toBe(401);
  }
  const blocked=await request.post('/api/admin/login',{data:{password}});
  expect(blocked.status()).toBe(429);
  expect(Number(blocked.headers()['retry-after'])).toBeGreaterThan(0);
});

test('login shows a specific temporary-block message', async ({page}) => {
  await page.route('**/api/admin/login',route => route.fulfill({status:429,headers:{'Retry-After':'120'},json:{error:'Too many requests'}}));
  await page.goto('/admin');
  await page.locator('#password').fill('test-password');
  await page.getByRole('button',{name:'Sign In',exact:true}).click();
  await expect(page.locator('#loginError')).toHaveText('Too many sign-in attempts. Please try again in 2 minutes.');
});

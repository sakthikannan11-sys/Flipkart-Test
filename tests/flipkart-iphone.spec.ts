import { expect, test, type Page } from '@playwright/test';

const FLIPKART_HOME = 'https://www.flipkart.com/';

test.use({ viewport: { width: 1280, height: 900 } });

test('search for an iPhone on Flipkart and add it to the cart', async ({ page }) => {
  await page.goto(FLIPKART_HOME);
  await dismissOverlays(page);

  await searchForIphone(page);
  const productName = await openFirstIphone(page);
  await addToCart(page);

  await page.getByRole('link', { name: /cart/i }).click();
  await expect(page).toHaveURL(/viewcart/);
  await expect(page.getByText(productName).first()).toBeVisible();
  await expect(page.getByText(/Qty:\s*1/i)).toBeVisible();
});

async function searchForIphone(page: Page) {
  const search = page.getByRole('textbox', { name: /search for products/i });
  await search.click();
  await search.fill('iphone');
  await search.press('Enter');

  await expect(page).toHaveURL(/[?&]q=iphone/i);
  await dismissOverlays(page);
}

async function openFirstIphone(page: Page): Promise<string> {
  const productLink = page.locator('a[href*="/p/"]').filter({ hasText: /Apple iPhone/i }).first();
  await expect(productLink).toBeVisible();

  const href = await productLink.getAttribute('href');
  if (!href) throw new Error('The first iPhone result has no product link.');
  const productUrl = new URL(href, FLIPKART_HOME).href;

  await page.goto(productUrl);

  await expect(page).toHaveURL(/\/p\//);
  const heading = page.getByRole('heading', { level: 1 });
  await expect(heading).toContainText(/iPhone/i);
  return (await heading.innerText()).trim();
}

async function addToCart(page: Page) {
  const labeledAddToCart = page.getByRole('button', { name: /add to cart/i });
  if (await labeledAddToCart.first().isVisible().catch(() => false)) {
    await labeledAddToCart.first().click();
    return;
  }

  // The cart control is an unlabeled icon in the bar next to "Buy now".
  // Flipkart hydrates that bar after first paint, so retry the click until the cart API accepts it.
  await expect(page.getByText('Buy now', { exact: true })).toBeVisible();
  await expect
    .poll(
      async () => {
        if (!(await markAddToCart(page))) return false;

        const added = page
          .waitForResponse((response) => response.url().includes('/api/5/cart') && response.ok(), {
            timeout: 4_000,
          })
          .then(() => true)
          .catch(() => false);
        await page.locator('#add-to-cart').click({ timeout: 4_000 }).catch(() => undefined);
        return added;
      },
      { timeout: 30_000, intervals: [1_000] },
    )
    .toBe(true);
}

async function markAddToCart(page: Page) {
  return page.evaluate(() => {
    const buyNow = [...document.querySelectorAll('div')].find(
      (element) => (element.textContent || '').trim() === 'Buy now',
    );
    let bar = buyNow?.parentElement ?? null;

    while (bar) {
      const rect = bar.getBoundingClientRect();
      const isActionBar =
        (bar.innerText || '').includes('Buy with EMI') &&
        !!bar.querySelector('svg') &&
        rect.height > 30 &&
        rect.height < 80;

      if (isActionBar) break;
      bar = bar.parentElement;
    }

    const icon = bar
      ? [...bar.querySelectorAll('div')].find((element) => {
          const rect = element.getBoundingClientRect();
          return (
            rect.width >= 36 &&
            rect.width <= 64 &&
            rect.height >= 36 &&
            rect.height <= 64 &&
            element.querySelector('svg') &&
            !(element.innerText || '').trim()
          );
        })
      : undefined;

    if (!icon) return false;
    icon.id = 'add-to-cart';
    icon.scrollIntoView({ block: 'center', inline: 'center' });
    return true;
  });
}


async function dismissOverlays(page: Page) {
  const closeButtons = [
    page.getByRole('button', { name: /close/i }),
    page.locator('button').filter({ hasText: '✕' }),
  ];

  for (const button of closeButtons) {
    const close = button.first();
    if (await close.isVisible().catch(() => false)) {
      await close.click().catch(() => undefined);
    }
  }
}

/**
 * Inline Google Forms helpers.
 *
 * Baserow stores some registration forms as `forms.gle` short links, which
 * cannot be embedded directly (they redirect to a page Google refuses to
 * frame). We resolve those to their canonical `docs.google.com/forms/...`
 * URLs here. When a new short link is added in Baserow, resolve it once with
 * `curl -sI https://forms.gle/<id>` and add it to the map below.
 */
const SHORT_FORM_URLS = {
  M6HeXHV5WVxDNwkF7:
    "https://docs.google.com/forms/d/e/1FAIpQLSdVeexI5gaYYytoHpuvTmEz5sQYkYllzFHPzx1QpdiFFHyulg/viewform",
  XPc8jS49SCfLErGD8:
    "https://docs.google.com/forms/d/e/1FAIpQLSccrxYznL_CKOR0Avt4vacfeLbjSJS3MxOrmQHtHZFpu_1i0g/viewform",
  Jkok2yRSPViH8tUi6:
    "https://docs.google.com/forms/d/e/1FAIpQLSczVNNe9g-tJ-q7EkIrTvJPtWFIiKRzYllvutpyx5ZQACIPiw/viewform",
  LTaCij7NPQC1CPNE8:
    "https://docs.google.com/forms/d/e/1FAIpQLSdqYK6EvSvPCIvr_S_wfiKnijRyJ0pREYqIA9xWbRZsQ6S3BQ/viewform",
  "7G811VxPsgPYdp9W8":
    "https://docs.google.com/forms/d/e/1FAIpQLSd4elI1aMRzLyZKzFfiexuXuWQIKveiYOaEGBIwyRENENuv3g/viewform",
  y3sy2mLgPEtNyHkQ7:
    "https://docs.google.com/forms/d/e/1FAIpQLSeYUnvase17o4yiD9A8oHRCsBRRMpGDrC5GBppyIqYjOyD4yA/viewform",
  YntvcTJqueoRj8ya6:
    "https://docs.google.com/forms/d/e/1FAIpQLSfHbV0-CiReDinCcdX79PCsQHEHMatj6BAiv05Bp9FmBP4HPQ/viewform",
  nHSiG62fzE4NPUMXA:
    "https://docs.google.com/forms/d/e/1FAIpQLSeCBuaU5KCQmZVoyjytEeCc7L3Sr4aLSRBT3hFE3WAtyreClg/viewform",
  KXysAmm6F9sHt5GW7:
    "https://docs.google.com/forms/d/e/1FAIpQLSfF1KuXvchgMw9bQ62aFPuUCWGyhGSzCWIFYwNELiFIK8N0nw/viewform",
};

/**
 * Returns a URL that can be embedded in an <iframe>, or "" when the link is
 * not a Google Form (e.g. a Google Sheet). Full `docs.google.com` form links
 * are kept as-is; `forms.gle` short links are swapped for their full URL.
 */
export function toEmbeddableFormUrl(url) {
  if (!url) return "";
  try {
    const parsed = new URL(url);
    let formUrl = null;
    if (parsed.hostname === "forms.gle") {
      const id = parsed.pathname.split("/").filter(Boolean)[0];
      formUrl = SHORT_FORM_URLS[id] || null;
    } else if (
      parsed.hostname === "docs.google.com" &&
      parsed.pathname.includes("/forms/")
    ) {
      formUrl = parsed.toString();
    }
    if (!formUrl) return "";
    const embedUrl = new URL(formUrl);
    embedUrl.searchParams.set("embedded", "true");
    return embedUrl.toString();
  } catch {
    return "";
  }
}

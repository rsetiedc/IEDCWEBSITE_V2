/**
 * Inline Google Forms helpers.
 *
 * A registration link stored in Baserow may be one of:
 *   - a full form URL   https://docs.google.com/forms/d/e/<id>/viewform
 *   - an edit URL       https://docs.google.com/forms/d/<id>/edit
 *   - a short link      https://forms.gle/<id>
 *
 * All three can be shown inside an <iframe>. Short links are resolved to their
 * canonical form URL with the cached map below when we have seen them before;
 * an unseen short link is embedded directly, because Google redirects it to the
 * form inside the iframe. That means new events work with no code change.
 *
 * We deliberately do NOT append `?embedded=true`: some forms answer that
 * parameter with HTTP 401, which leaves a blank frame. The plain `/viewform`
 * page is framable (its `frame-ancestors` policy is report-only), so it is the
 * reliable choice for every form.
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
  // RePurpose — open event
  yxaCe8BJuAyMUSF1A:
    "https://docs.google.com/forms/d/e/1FAIpQLScWZDBi3XfKOo7YBdZ1bFnE0-dQmH7QlZ2AHReoMhbJPFYXIA/viewform",
  // StopVerse — open event
  "19hK91Fm1yiqvqcr7":
    "https://docs.google.com/forms/d/e/1FAIpQLSeObXo7O7OHeS4OC75472uwzekmzPddnppCS0wm-1l0zBHyCA/viewform",
  // Smart India Hackathon internal selection (snapshot)
  qcJB2fbcsDpYCNQ96:
    "https://docs.google.com/forms/d/e/1FAIpQLScrsKWzRuJZ6TCXC7KEP13vkK98jo4DTxFo6PPUTuLfj8IuBQ/viewform",
};

/** True for any Google Forms URL we know how to embed. */
function isGoogleFormsHost(parsed) {
  if (parsed.hostname === "forms.gle") return true;
  return (
    (parsed.hostname === "docs.google.com" || parsed.hostname === "forms.google.com") &&
    parsed.pathname.includes("/forms/")
  );
}

/**
 * Turn an owner/edit URL into its public, embeddable `/viewform` equivalent.
 * `https://docs.google.com/forms/d/<id>/edit` -> `.../viewform`.
 */
function normalizeFormPath(pathname) {
  return pathname.replace(/\/(edit|copy|preview)$/i, "/viewform");
}

/**
 * Returns a URL that can be embedded in an <iframe>, or "" when the link is
 * not a Google Form (e.g. a Google Sheet or an external site) so the caller
 * can fall back to opening it in a new tab.
 */
export function toEmbeddableFormUrl(url) {
  if (!url) return "";
  try {
    const parsed = new URL(String(url).trim());
    if (!isGoogleFormsHost(parsed)) return "";

    // Known short link -> canonical form URL.
    if (parsed.hostname === "forms.gle") {
      const id = parsed.pathname.split("/").filter(Boolean)[0];
      const resolved = SHORT_FORM_URLS[id];
      // Unknown short link: embed it directly — Google redirects the iframe to
      // the form, so newly added events work without a code change.
      if (!resolved) return parsed.toString();
      return new URL(resolved).toString();
    }

    parsed.pathname = normalizeFormPath(parsed.pathname);
    return parsed.toString();
  } catch {
    return "";
  }
}

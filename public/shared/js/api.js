(function () {
  async function request(url, options) {
    const response = await fetch(url, options);
    const contentType = response.headers.get('content-type') || '';
    const body = contentType.includes('application/json')
      ? await response.json()
      : await response.text();

    if (!response.ok) {
      const message = body && typeof body === 'object' && body.error
        ? body.error
        : response.statusText;
      throw new Error(message || `Request failed (${response.status})`);
    }

    return body;
  }

  window.FoodPlaceAPI = Object.freeze({ request });
})();

(function () {
  function formatMoney(amount) {
    return new Intl.NumberFormat('bn-BD', {
      maximumFractionDigits: 2
    }).format(Number(amount) || 0);
  }

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, character => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    })[character]);
  }

  window.FoodPlaceUtils = Object.freeze({ formatMoney, escapeHtml });
})();

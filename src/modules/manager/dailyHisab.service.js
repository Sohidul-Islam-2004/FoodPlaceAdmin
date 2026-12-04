function sumRows(rows) {
  return (rows || []).reduce((total, row) => total + (+row.amount || 0), 0);
}

function sheetTotals(sheet) {
  const breakfast = sumRows(sheet.breakfast);
  const lunch = sumRows(sheet.lunch);
  const dinner = sumRows(sheet.dinner);
  const other = sumRows(sheet.other);
  const foundation = sumRows(sheet.foundation);
  const running = sumRows(sheet.running);
  const partyCost = sumRows(sheet.party);
  const purchase = sumRows(sheet.purchase);
  const staffCost = sumRows(sheet.staffCost);
  const bangla = breakfast + lunch + dinner;
  const totalSell = bangla + other;
  const totalCost = partyCost + purchase + foundation + running + staffCost;

  return {
    breakfast,
    lunch,
    dinner,
    bangla,
    other,
    totalSell,
    foundation,
    running,
    fr: foundation + running,
    partyCost,
    purchase,
    staffCost,
    totalCost,
    balance: totalSell - totalCost
  };
}

module.exports = { sheetTotals };

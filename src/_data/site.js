module.exports = {
  title: 'Оренда',
  shortDescription: "База даних оголошення про оренду нерухомості, транспортних засобів та обладнання",
  description: "Оренда — це публічна онлайн-база даних з відкритим кодом про орендовані активи. Переглядайте квартири, будинки, транспортні засоби, обладнання тощо. Фільтруйте за ціною, типом, місцем розташування та характеристиками!",
  keywords: ["оренда", "квартира", "будинок", "земля", "кімната", "транспорт", "техніка", "база даних", "машина", "обладнання", "здається"],
  paginate: 4,
  logo: '/assets/svg/logo/main.svg',
  // Submit endpoint for the add-property form. Site-specific, so it lives with
  // the site data rather than in the form config (src/_data/add-property.yml).
  addPropertyEndpoint: 'https://add-rent-worker.nameless-shape-ac40.workers.dev',
  // Submit endpoint for the demo form. Site-specific, same worker as add-property.
  demoEndpoint: 'https://add-rent-worker.nameless-shape-ac40.workers.dev/?form=demo',
  // Submit endpoint for the notify form (property page modal).
  notifyEndpoint: 'https://notify-worker.nameless-shape-ac40.workers.dev',
  // Turnstile (public config only). Secret key stays in Worker secrets.
  turnstile: {
    enabled: true,
    sitekey: '0x4AAAAAAGwfzkr7xf8ZqKxz',
    language: 'uk-ua',
    localHosts: ['localhost', '127.0.0.1']
  }
};
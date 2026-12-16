module.exports = {
  title: 'Оренда',
  shortDescription: "База даних оголошення про оренду нерухомості, транспортних засобів та обладнання",
  description: "Оренда — це публічна онлайн-база даних з відкритим кодом про орендовані активи. Переглядайте квартири, будинки, транспортні засоби, обладнання тощо. Фільтруйте за ціною, типом, місцем розташування та характеристиками!",
  keywords: ["оренда", "квартира", "будинок", "земля", "кімната", "транспорт", "техніка", "база даних", "машина", "обладнання", "здається"],
  paginate: 4,
  logo: '/assets/svg/logo/main.svg',
  // Default submit endpoint for all page forms (add-property/add-rent/demo).
  // Site-specific: the form config stays agnostic; Worker reads the form id from payload.
  defaultFormEndpoint: 'https://add-rent-worker.nameless-shape-ac40.workers.dev',
  // Turnstile (public config only). Secret key stays in Worker secrets.
  turnstile: {
    enabled: true,
    sitekey: '0x4AAAAAAGwfzkr7xf8ZqKxz',
    language: 'uk-ua',
    localHosts: ['localhost', '127.0.0.1']
  }
};
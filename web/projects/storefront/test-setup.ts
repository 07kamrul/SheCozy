/** Every test starts like a first visit: in English and with nothing saved by the test before it. */
beforeEach(() => {
  localStorage.clear();
  document.cookie = 'sc_lang=; path=/; max-age=0';
});

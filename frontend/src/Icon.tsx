const paths = {
  sheet: 'M5 3h10l4 4v14H5z M14 3v5h5 M8 12h8 M8 16h8 M11 12v6',
  upload: 'M12 16V3m-5 5 5-5 5 5M4 15v5h16v-5',
  download: 'M12 3v13m-5-5 5 5 5-5M4 16v5h16v-5',
  history: 'M3 5v5h5M3.5 10A9 9 0 1 1 4 16M12 7v5l3 2',
  refresh: 'M4 4v6h6M4 10a8 8 0 1 1 1 7',
  back: 'M20 12H4m6-6-6 6 6 6',
  next: 'M9 6l6 6-6 6',
  prev: 'M15 6l-6 6 6 6',
  check: 'M5 12l5 5L20 7',
  close: 'M6 6l12 12M18 6 6 18',
}

export function Icon({name}: {name: keyof typeof paths}) {
  return <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none"
    stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d={paths[name]} />
  </svg>
}

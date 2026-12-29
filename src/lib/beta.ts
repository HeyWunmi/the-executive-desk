export const candidate = import.meta.env.VITE_NORTHSTAR === 'candidate'
export const beta =
  candidate || import.meta.env.VITE_NORTHSTAR === 'beta-staging'
export const betaLabel = 'Beta Assessment — Not a Certification'

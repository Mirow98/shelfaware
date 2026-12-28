import { describe, expect, it } from 'vitest'
import { paceOf, rate } from './pace'

const goal = { start: '2026-12-01', end: '2027-01-31' }
const measured = (done: number, total = 12, done_in_period = done) => ({
  goal,
  total,
  done,
  done_in_period,
  minutes_left: (total - done) * 100,
})

describe('rate', () => {
  it('counts days per title, or titles per day', () => {
    expect(rate(35, 6)).toEqual({ every: 5 })
    expect(rate(7, 6)).toEqual({ every: 1 })
    expect(rate(3, 7)).toEqual({ perDay: 3 })
  })
})

describe('paceOf', () => {
  it('says what is left per day and when it ends', () => {
    const pace = paceOf(measured(6), '2026-12-27')

    expect(pace).toMatchObject({ state: 'ahead', left: 6, daysLeft: 35, need: { every: 5 }, minutesPerDay: 18 })
    expect(pace.end).toBe('2027-01-22')
    expect(pace.spare).toBe(9)
  })

  it('is behind when less is done than the time gone', () => {
    const pace = paceOf(measured(1), '2026-12-27')

    expect(pace.state).toBe('behind')
    expect(pace.spare).toBeLessThan(0)
  })

  it('does not measure the pace by what was done before', () => {
    expect(paceOf(measured(6, 12, 0), '2026-12-27').end).toBeNull()
  })

  it('knows the states outside the period', () => {
    expect(paceOf(measured(0), '2026-11-28')).toMatchObject({ state: 'soon', startsIn: 3, gone: null })
    expect(paceOf(measured(3), '2027-02-01')).toMatchObject({ state: 'over', need: null, gone: null })
    expect(paceOf(measured(12), '2026-12-27').state).toBe('full')
    expect(paceOf(measured(0, 0), '2026-12-27').state).toBe('empty')
  })

  it('counts the last day', () => {
    const pace = paceOf(measured(10), '2027-01-31')

    expect(pace).toMatchObject({ daysLeft: 0, need: { perDay: 2 } })
  })
})

export type DescriptiveStatistics = {
  count: number
  minimum: number | null
  maximum: number | null
  mean: number | null
  median: number | null
  standardDeviation: number | null
  variance: number | null
}

export type LikertDistribution = {
  counts: [number, number, number, number, number]
  unfavourablePercentage: number | null
  neutralPercentage: number | null
  favourablePercentage: number | null
}

function finiteNumbers(values: unknown[]): number[] {
  return values
    .filter((value) => (
      value !== null &&
      value !== undefined &&
      value !== '' &&
      typeof value !== 'boolean'
    ))
    .map(Number)
    .filter(Number.isFinite)
}

export function calculateDescriptiveStatistics(
  values: unknown[],
): DescriptiveStatistics {
  const numbers = finiteNumbers(values).sort((left, right) => left - right)
  const count = numbers.length

  if (count === 0) {
    return {
      count: 0,
      minimum: null,
      maximum: null,
      mean: null,
      median: null,
      standardDeviation: null,
      variance: null,
    }
  }

  const mean = numbers.reduce((total, value) => total + value, 0) / count
  const middle = Math.floor(count / 2)
  const median = count % 2 === 0
    ? (numbers[middle - 1] + numbers[middle]) / 2
    : numbers[middle]
  const variance = numbers.reduce(
    (total, value) => total + ((value - mean) ** 2),
    0,
  ) / count

  return {
    count,
    minimum: numbers[0],
    maximum: numbers[count - 1],
    mean,
    median,
    standardDeviation: Math.sqrt(variance),
    variance,
  }
}

export function calculateLikertDistribution(
  values: unknown[],
): LikertDistribution {
  const numbers = finiteNumbers(values).filter(
    (value) => Number.isInteger(value) && value >= 1 && value <= 5,
  )
  const counts = [1, 2, 3, 4, 5].map(
    (score) => numbers.filter((value) => value === score).length,
  ) as LikertDistribution['counts']
  const total = numbers.length

  return {
    counts,
    unfavourablePercentage: total > 0 ? (counts[0] + counts[1]) / total : null,
    neutralPercentage: total > 0 ? counts[2] / total : null,
    favourablePercentage: total > 0 ? (counts[3] + counts[4]) / total : null,
  }
}

export interface ProviderRatings {
  rating_google?: number | null;
  rating_healthgrades?: number | null;
  rating_vitals?: number | null;
  rating_zocdoc?: number | null;
  review_count_total?: number;
}

export function computeCompositeRating(provider: ProviderRatings): number {
  const sources = [
    { rating: provider.rating_google, weight: 0.30, minReviews: 5 },
    { rating: provider.rating_healthgrades, weight: 0.30, minReviews: 3 },
    { rating: provider.rating_vitals, weight: 0.20, minReviews: 3 },
    { rating: provider.rating_zocdoc, weight: 0.20, minReviews: 3 },
  ];

  let totalWeight = 0;
  let weightedSum = 0;

  for (const source of sources) {
    if (source.rating != null) {
      const prior = 3.5;
      const priorWeight = source.minReviews;
      const reviewCount = provider.review_count_total || 1;
      const adjustedRating = (source.rating * reviewCount + prior * priorWeight) / (reviewCount + priorWeight);
      weightedSum += adjustedRating * source.weight;
      totalWeight += source.weight;
    }
  }

  if (totalWeight === 0) return 3.0;
  return Math.round((weightedSum / totalWeight) * 10) / 10;
}

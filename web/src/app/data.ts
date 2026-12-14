import { useQuery } from "@tanstack/react-query";
import { api } from "../api/client";
import type { Selection } from "./selection";

export class ApiError extends Error {
  constructor(readonly status: number) {
    super("Unable to load trade data");
  }
}
export function useCatalog(id: string | null) {
  return useQuery({
    queryKey: ["catalog", id],
    queryFn: async ({ signal }) => {
      const { data, response } = await api.GET("/api/v1/catalog", {
        params: { query: id === null ? {} : { release_id: id } },
        signal,
      });
      if (!data || (id !== null && data.release.id !== id))
        throw new ApiError(response.status);
      return data;
    },
  });
}
export function useSeries(s: Selection | undefined) {
  const filters = s && {
    release_id: s.release_id,
    reporter: s.reporter,
    partners: s.partners,
    start: s.start,
    end: s.end,
  };
  return useQuery({
    queryKey: ["series", filters],
    enabled: !!filters,
    staleTime: Infinity,
    queryFn: async ({ signal }) => {
      if (!filters) throw new Error("Missing selection");
      const { data, response } = await api.GET("/api/v1/series", {
        params: { query: filters },
        signal,
      });
      if (!data || data.release.id !== filters.release_id)
        throw new ApiError(response.status);
      return data;
    },
  });
}

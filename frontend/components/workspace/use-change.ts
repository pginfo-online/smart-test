"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { errorText, sessionKey } from "@/lib/api";

export function useChange<T>(mutationFn: (args: T) => Promise<unknown>, message: string, onDone?: () => void) {
  const cache = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () => {
      void cache.invalidateQueries({ queryKey: ["workspace"] });
      void cache.invalidateQueries({ queryKey: sessionKey });
      if (message) toast.success(message);
      onDone?.();
    },
    onError: (error) => {
      void cache.invalidateQueries({ queryKey: ["workspace"] });
      toast.error(errorText(error));
    },
  });
}

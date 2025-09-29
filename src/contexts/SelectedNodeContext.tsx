import React, { createContext, useContext, useState } from "react";

type Ctx = {
  selectedId: string | null;
  setSelectedId: React.Dispatch<React.SetStateAction<string | null>>;
};

const SelectedNodeContext = createContext<Ctx | undefined>(undefined);

export const SelectedNodeProvider: React.FC<React.PropsWithChildren> = ({ children }) => {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  return (
    <SelectedNodeContext.Provider value={{ selectedId, setSelectedId }}>
      {children}
    </SelectedNodeContext.Provider>
  );
};

export function useSelectedNode() {
  const ctx = useContext(SelectedNodeContext);
  if (!ctx) {
    throw new Error("useSelectedNode must be used inside <SelectedNodeProvider>");
  }
  return ctx;
}

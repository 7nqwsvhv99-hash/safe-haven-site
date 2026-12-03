"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Check, ChevronDown, Search, X } from "lucide-react";

type AnimalOption = {
  id: string;
  name: string;
  animalId: string;
};

export function AnimalRecordPicker({
  animals,
  selectedAnimalId,
  reviewOnly = false,
}: {
  animals: AnimalOption[];
  selectedAnimalId: string;
  reviewOnly?: boolean;
}) {
  const [selectedId, setSelectedId] = useState(selectedAnimalId);
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(false);
  const selectedAnimal = animals.find((animal) => animal.id === selectedId);
  const filteredAnimals = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    if (!query) return animals;
    return animals.filter((animal) =>
      `${animal.name} ${animal.animalId}`.toLocaleLowerCase().includes(query),
    );
  }, [animals, search]);

  const clearHref = reviewOnly ? "/portal/medical?view=review" : "/portal/medical";

  return (
    <form method="get" className="flex flex-wrap items-end gap-3 rounded-2xl border bg-white p-4 shadow-sm">
      {reviewOnly && <input type="hidden" name="view" value="review" />}
      <input type="hidden" name="animalId" value={selectedId} />
      <div className="relative min-w-56 flex-1">
        <label htmlFor="medical-animal-picker" className="block text-sm font-medium">
          Select an animal to review or record care
        </label>
        <div className="relative mt-2">
          <button
            id="medical-animal-picker"
            type="button"
            aria-haspopup="listbox"
            aria-expanded={open}
            onClick={() => {
              setSearch("");
              setOpen((current) => !current);
            }}
            className="flex w-full items-center justify-between rounded-xl border bg-white py-2.5 pl-3 pr-5 text-left focus:outline-none focus:ring-2 focus:ring-blue-600"
          >
            <span className={selectedAnimal ? "text-foreground" : "text-muted-foreground"}>
              {selectedAnimal
                ? `${selectedAnimal.name}${selectedAnimal.animalId ? ` · ${selectedAnimal.animalId}` : ""}`
                : "Select an animal"}
            </span>
            <ChevronDown className={`ml-3 h-4 w-4 shrink-0 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden="true" />
          </button>

          {open && (
            <div className="absolute left-0 right-0 top-full z-30 mt-2 overflow-hidden rounded-xl border bg-white shadow-lg">
              <div className="flex items-center gap-2 border-b px-3">
                <Search className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                <input
                  autoFocus
                  type="search"
                  role="combobox"
                  aria-label="Search animals by name or ID"
                  aria-controls="medical-animal-options"
                  aria-expanded="true"
                  aria-autocomplete="list"
                  value={search}
                  onChange={(event) => {
                    setSearch(event.target.value);
                    setSelectedId("");
                  }}
                  onKeyDown={(event) => {
                    if (event.key === "Escape") setOpen(false);
                    if (event.key === "Enter" && filteredAnimals.length === 1) {
                      event.preventDefault();
                      setSelectedId(filteredAnimals[0].id);
                      setOpen(false);
                    }
                  }}
                  placeholder="Type an animal name or ID"
                  className="min-w-0 flex-1 py-3 text-sm outline-none placeholder:text-muted-foreground"
                />
                {search && (
                  <button type="button" onClick={() => setSearch("")} aria-label="Clear animal search" className="rounded p-1 text-muted-foreground hover:bg-slate-100">
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                )}
              </div>
              <ul id="medical-animal-options" role="listbox" className="max-h-64 overflow-y-auto p-1">
                {filteredAnimals.length ? filteredAnimals.map((animal) => {
                  const isSelected = selectedId === animal.id;
                  return (
                    <li key={animal.id}>
                      <button
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        onClick={() => {
                          setSelectedId(animal.id);
                          setSearch("");
                          setOpen(false);
                        }}
                        className="flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-left text-sm hover:bg-orange-50 focus:bg-orange-50 focus:outline-none"
                      >
                        <span>{animal.name}{animal.animalId ? ` · ${animal.animalId}` : ""}</span>
                        {isSelected && <Check className="ml-3 h-4 w-4 text-primary" aria-hidden="true" />}
                      </button>
                    </li>
                  );
                }) : <li className="px-3 py-3 text-sm text-muted-foreground">No matching animals found.</li>}
              </ul>
            </div>
          )}
        </div>
      </div>
      <button disabled={!selectedId} className="rounded-full border bg-white px-5 py-2.5 font-semibold hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50">Open animal record</button>
      {selectedAnimal && <Link href={clearHref} className="rounded-full border border-orange-200 bg-white px-5 py-2.5 font-semibold text-primary hover:bg-orange-50">Close animal record</Link>}
    </form>
  );
}

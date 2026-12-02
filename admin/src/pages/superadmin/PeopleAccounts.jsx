import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Users, Building2, AlertTriangle } from "lucide-react";
import { listOrganizations, listPeople } from "../../api/superadmin.js";
import usePageHeader from "../../hooks/usePageHeader.js";
import { useDebounce } from "../../hooks/useDebounce.js";
import Card, { CardHeader } from "../../components/ui/Card.jsx";
import Badge from "../../components/ui/Badge.jsx";
import SearchInput from "../../components/ui/SearchInput.jsx";
import Pagination from "../../components/ui/Pagination.jsx";
import Button from "../../components/ui/Button.jsx";
import { Select } from "../../components/ui/Input.jsx";
import { Table, Thead, Th, Tbody, Tr, Td } from "../../components/ui/Table.jsx";
import { PageLoader } from "../../components/ui/Spinner.jsx";
import EmptyState from "../../components/ui/EmptyState.jsx";

// Platform view of the organization upgrade, phase 1. Read only: it shows the
// new organization, person and account records that sit alongside the old
// ones. Nobody signs in with these yet (admins still use email, drivers phone).

const ROLE_LABELS = {
  superadmin: "Super Admin",
  admin: "Admin",
  driver: "Driver",
  rep: "Rep",
  areaRep: "Area rep",
  assistant: "Assistant",
  personnel: "Personnel",
};
const ROLE_TONES = {
  superadmin: "brand",
  admin: "brand",
  driver: "success",
  rep: "warning",
  areaRep: "warning",
};
const SIGN_IN = {
  email: "Email",
  phone: "Phone",
  username: "Username",
  none: "None",
};

function TypeBadge({ type }) {
  return (
    <Badge tone={type === "Other" ? "warning" : "neutral"}>
      {type === "Other" ? "Other organization" : "School"}
    </Badge>
  );
}

function Stat({ label, value }) {
  return (
    <div className="rounded-xl border border-slate-100 bg-white p-4 dark:border-slate-800 dark:bg-navy-light">
      <p className="text-xs font-medium uppercase tracking-wide text-slate-400">
        {label}
      </p>
      <p className="mt-1 text-2xl font-semibold tabular-nums text-slate-800 dark:text-slate-100">
        {value ?? "–"}
      </p>
    </div>
  );
}

function ErrorCard({ what, error, onRetry }) {
  return (
    <div
      className="flex flex-col items-center gap-3 px-6 py-10 text-center"
      role="alert"
    >
      <AlertTriangle className="h-6 w-6 text-red-500" />
      <p className="text-sm font-semibold text-red-600">
        Couldn&apos;t load {what}.
      </p>
      <p className="text-sm text-slate-500 dark:text-slate-400">
        {error?.message || "No response from the server."}
      </p>
      <Button variant="outline" size="sm" onClick={onRetry}>
        Try again
      </Button>
    </div>
  );
}

export default function PeopleAccounts() {
  usePageHeader({ breadcrumb: ["AwaBus", "Platform", "People and accounts"] });
  const [search, setSearch] = useState("");
  const [role, setRole] = useState("");
  const [page, setPage] = useState(1);
  const debounced = useDebounce(search);

  const orgs = useQuery({
    queryKey: ["superadmin", "organizations"],
    queryFn: listOrganizations,
  });
  const people = useQuery({
    queryKey: ["superadmin", "people", debounced, role, page],
    queryFn: () => listPeople({ search: debounced, role, page }),
    placeholderData: (prev) => prev,
  });

  if (orgs.isLoading && people.isLoading)
    return <PageLoader label="Loading people and accounts..." />;

  const summary = people.data?.summary;
  const pagination = people.data?.pagination;

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-2xl font-semibold text-slate-800 dark:text-slate-100">
          People and accounts
        </h1>
        <p className="mt-1 max-w-3xl text-sm text-slate-500 dark:text-slate-400">
          Every organization, and every person with their accounts. One person
          can hold accounts in several organizations. Sign-in has not changed:
          admins still use their email and drivers their phone number. Usernames
          come in a later step.
        </p>
      </div>

      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Organizations" value={orgs.data?.organizations.length} />
        <Stat label="People" value={summary?.people} />
        <Stat label="Accounts" value={summary?.accounts} />
        <Stat
          label="People with several accounts"
          value={summary?.withSeveralAccounts}
        />
      </div>

      <Card className="mb-6">
        <CardHeader
          title="Organizations"
          subtitle="Type, short code and the username ending each organization will use"
        />
        {orgs.isError ? (
          <ErrorCard
            what="the organizations"
            error={orgs.error}
            onRetry={orgs.refetch}
          />
        ) : orgs.data?.organizations.length ? (
          <>
            <ul className="divide-y divide-slate-100 md:hidden dark:divide-slate-800">
              {orgs.data.organizations.map((o) => (
                <li key={o.id} className="px-5 py-4">
                  <div className="flex items-start justify-between gap-3">
                    <p className="font-medium text-slate-800 dark:text-slate-100">
                      {o.name}
                    </p>
                    <Badge>{o.status}</Badge>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
                    <TypeBadge type={o.type} />
                    <span className="font-mono text-slate-600 dark:text-slate-300">
                      {o.code}
                    </span>
                    <span className="font-mono text-slate-400">
                      name.{o.usernameEnding}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-400">
                    {o.accounts} account{o.accounts === 1 ? "" : "s"}
                  </p>
                  {o.codeProblem && (
                    <p className="mt-1 flex items-center gap-1 text-xs text-amber-700 dark:text-amber-400">
                      <AlertTriangle className="h-3.5 w-3.5" /> {o.codeProblem}
                    </p>
                  )}
                </li>
              ))}
            </ul>
            <div className="hidden md:block">
              <Table>
                <Thead>
                  <Th>Organization</Th>
                  <Th>Type</Th>
                  <Th>Short code</Th>
                  <Th>Username ending</Th>
                  <Th className="text-right">Accounts</Th>
                  <Th>Status</Th>
                </Thead>
                <Tbody>
                  {orgs.data.organizations.map((o) => (
                    <Tr key={o.id}>
                      <Td className="font-medium text-slate-800 dark:text-slate-100">
                        {o.name}
                      </Td>
                      <Td>
                        <TypeBadge type={o.type} />
                      </Td>
                      <Td>
                        <span className="font-mono text-sm">{o.code}</span>
                        {o.codeProblem && (
                          <p className="mt-1 flex items-center gap-1 text-xs text-amber-700 dark:text-amber-400">
                            <AlertTriangle className="h-3.5 w-3.5" />{" "}
                            {o.codeProblem}
                          </p>
                        )}
                      </Td>
                      <Td className="font-mono text-sm text-slate-500">
                        name.{o.usernameEnding}
                      </Td>
                      <Td className="text-right tabular-nums">{o.accounts}</Td>
                      <Td>
                        <Badge>{o.status}</Badge>
                      </Td>
                    </Tr>
                  ))}
                </Tbody>
              </Table>
            </div>
          </>
        ) : (
          <EmptyState
            icon={Building2}
            title="No organizations yet"
            description="Organizations appear here once a school exists and the upgrade backfill has run."
          />
        )}
        {orgs.data?.missingFromOrganizations > 0 && (
          <p className="border-t border-slate-100 px-5 py-3 text-sm text-amber-700 dark:border-slate-800 dark:text-amber-400">
            {orgs.data.missingFromOrganizations} school(s) have no organization
            record yet. Run the phase 1 backfill on the server.
          </p>
        )}
      </Card>

      <Card>
        <CardHeader
          title="People"
          subtitle="Each person, with every account they hold and how it signs in today"
        />
        <div className="flex flex-col gap-3 px-5 pb-4 sm:flex-row">
          <SearchInput
            value={search}
            onChange={(v) => {
              setSearch(v);
              setPage(1);
            }}
            placeholder="Search by name, email or phone"
            className="sm:max-w-sm sm:flex-1"
          />
          <Select
            value={role}
            onChange={(e) => {
              setRole(e.target.value);
              setPage(1);
            }}
            className="sm:w-48"
            aria-label="Filter by role"
          >
            <option value="">All roles</option>
            {Object.entries(ROLE_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </Select>
        </div>
        {people.isError ? (
          <ErrorCard
            what="the people"
            error={people.error}
            onRetry={people.refetch}
          />
        ) : people.data?.people.length ? (
          <>
            <ul className="divide-y divide-slate-100 md:hidden dark:divide-slate-800">
              {people.data.people.map((p) => (
                <li key={p.id} className="px-5 py-4">
                  <p className="font-medium text-slate-800 dark:text-slate-100">
                    {p.name}
                  </p>
                  <p className="break-all text-sm text-slate-500">
                    {p.email || "No email"}
                  </p>
                  <p className="text-sm text-slate-500">
                    {p.phone || "No phone"}
                  </p>
                  <ul className="mt-3 space-y-2">
                    {p.accounts.map((a) => (
                      <li
                        key={a.id}
                        className="rounded-lg bg-slate-50 p-3 dark:bg-navy"
                      >
                        <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                          {a.organization
                            ? a.organization.name
                            : "Whole platform"}
                        </p>
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                          {a.roles.map((r) => (
                            <Badge key={r} tone={ROLE_TONES[r] || "neutral"}>
                              {ROLE_LABELS[r] || r}
                            </Badge>
                          ))}
                        </div>
                        <p className="mt-1.5 text-xs text-slate-400">
                          Signs in with {SIGN_IN[a.signInWith].toLowerCase()}
                        </p>
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
            <div className="hidden md:block">
              <Table>
                <Thead>
                  <Th>Person</Th>
                  <Th>Contact</Th>
                  <Th>Accounts</Th>
                </Thead>
                <Tbody>
                  {people.data.people.map((p) => (
                    <Tr key={p.id} className="align-top">
                      <Td>
                        <p className="font-medium text-slate-800 dark:text-slate-100">
                          {p.name}
                        </p>
                        <p className="text-xs text-slate-400">
                          {p.accounts.length} account
                          {p.accounts.length === 1 ? "" : "s"}
                        </p>
                      </Td>
                      <Td className="text-sm">
                        <p>
                          {p.email || (
                            <span className="text-slate-400">No email</span>
                          )}
                        </p>
                        <p className="text-slate-500">
                          {p.phone || "No phone"}
                        </p>
                      </Td>
                      <Td>
                        <ul className="space-y-2">
                          {p.accounts.map((a) => (
                            <li
                              key={a.id}
                              className="flex flex-wrap items-center gap-2 text-sm"
                            >
                              <span className="min-w-40 font-medium text-slate-700 dark:text-slate-200">
                                {a.organization
                                  ? a.organization.name
                                  : "Whole platform"}
                              </span>
                              {a.roles.map((r) => (
                                <Badge
                                  key={r}
                                  tone={ROLE_TONES[r] || "neutral"}
                                >
                                  {ROLE_LABELS[r] || r}
                                </Badge>
                              ))}
                              <span className="text-xs text-slate-400">
                                Signs in with{" "}
                                {SIGN_IN[a.signInWith].toLowerCase()}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </Td>
                    </Tr>
                  ))}
                </Tbody>
              </Table>
            </div>
            <Pagination
              page={pagination.page}
              totalPages={pagination.totalPages}
              onChange={setPage}
              label={`${pagination.total} people`}
            />
          </>
        ) : (
          <EmptyState
            icon={Users}
            title={search || role ? "No one matches" : "No people yet"}
            description={
              search || role
                ? "Try another name, email, phone or role."
                : "People appear here once the upgrade backfill has run."
            }
          />
        )}
      </Card>
    </div>
  );
}

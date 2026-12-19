import type { IDataObject } from 'n8n-workflow';

export interface Diff {
	/** What to remember for the next poll. */
	seen: IDataObject;
	changed: IDataObject[];
	/** Shown when the node is tested by hand. */
	sample?: IDataObject;
}

const latest = (rows: IDataObject[], field: string): IDataObject | undefined =>
	[...rows].sort((a, b) => String(b[field] ?? '').localeCompare(String(a[field] ?? '')))[0];

export function diffDocuments(
	rows: IDataObject[],
	previous: IDataObject | undefined,
	wanted: string[],
): Diff {
	// Entries that are no longer visible are kept, so they are not "new" when they reappear.
	const seen: IDataObject = { ...previous };
	const changed: IDataObject[] = [];
	for (const row of rows) {
		const id = String(row.doc_id);
		const signOff = [row.reviewed, row.approved, row.verified, row.suitability_code].join('|');
		const old = previous?.[id] as IDataObject | undefined;
		const changes: string[] = [];
		const version = Number(row.revision);
		if (!old) changes.push('new');
		else {
			if (version > Number(old.version)) changes.push('newVersion');
			if (row.status !== old.status) changes.push('status');
			if (signOff !== old.signOff) changes.push('signOff');
		}
		seen[id] = { version, status: row.status, signOff };
		if (changes.some((change) => wanted.includes(change))) {
			changed.push({ ...row, changes, previousStatus: old?.status ?? null });
		}
	}
	return { seen, changed, sample: latest(rows, 'updated_at') };
}

/** Every imported version is a model of its own, so a model not seen before is a new import. */
export function diffModels(rows: IDataObject[], previous: IDataObject | undefined): Diff {
	const seen: IDataObject = { ...previous };
	const ready = rows.filter((row) => row.ingest_status === 'complete');
	const changed = ready.filter((row) => !previous?.[String(row.model_id)]);
	for (const row of changed) seen[String(row.model_id)] = true;
	return { seen, changed, sample: latest(ready, 'ingested_at') };
}

export function diffIssues(rows: IDataObject[], previous: IDataObject | undefined): Diff {
	const seen: IDataObject = { ...previous };
	const changed: IDataObject[] = [];
	for (const row of rows) {
		const id = String(row.guid);
		const stamp = String(row.modified_date ?? row.creation_date);
		if (previous?.[id] !== stamp) {
			changed.push({ ...row, change: previous?.[id] ? 'updated' : 'created' });
		}
		seen[id] = stamp;
	}
	return { seen, changed, sample: latest(rows, 'creation_date') };
}

export function diffNotifications(rows: IDataObject[], previous: IDataObject | undefined): Diff {
	const lastId = Number(previous?.lastId ?? 0);
	// The server sends the newest first; pass them on oldest first.
	const changed = rows.filter((row) => Number(row.id) > lastId).reverse();
	return {
		seen: { lastId: Math.max(lastId, ...rows.map((row) => Number(row.id))) },
		changed,
		sample: rows[0],
	};
}

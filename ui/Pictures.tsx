/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// The pictures of your test results as the panel shows them, and the buttons to choose or remove one.

import { Button } from "@components/Button";
import { chooseFile } from "@utils/web";
import { useEffect, useState } from "@webpack/common";

import { notify } from "../engine";
import { dropPicture, keepPicture, loadPictures, pictureOf, Pictures } from "../testPictures";

/** your kept pictures, and how to change them from the panel */
export function useTestPictures(): [Pictures, (next: Promise<Pictures>) => void] {
    const [pictures, setPictures] = useState<Pictures>({});
    const take = (next: Promise<Pictures>) => void next.then(setPictures, error => notify(String(error?.message ?? error), "critical"));
    useEffect(() => take(loadPictures()), []);
    return [pictures, take];
}

export const TestPicture = ({ src, name }: { src: string; name: string; }) =>
    <img src={src} alt={`Your ${name} result`} style={{ display: "block", maxWidth: "100%", borderRadius: 6, margin: "8px 0" }} />;

/** the picture of one test, with the buttons to choose, replace or remove it */
export function PicturePicker({ name, pictures, take }: { name: string; pictures: Pictures; take(next: Promise<Pictures>): void; }) {
    const src = pictureOf(pictures, name);
    return (
        <>
            {src && <TestPicture src={src} name={name} />}
            <div className="vc-voicebox-row">
                <Button size="small" variant="secondary" onClick={async () => {
                    const file = await chooseFile("image/*");
                    if (file) take(keepPicture(name, file));
                }}>{src ? "Replace the picture" : "Add a picture of the result"}</Button>
                {src && <Button size="small" variant="secondary" onClick={() => take(dropPicture(name))}>Remove the picture</Button>}
            </div>
        </>
    );
}

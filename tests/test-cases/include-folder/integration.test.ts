import {WriteStreamsMock} from "../../../src/write-streams.js";
import {handler} from "../../../src/handler.js";
import {initBashSpy, initSpawnSpy} from "../../mocks/utils.mock.js";
import {WhenStatics} from "../../mocks/when-statics.js";
import {Shell} from "../../../src/shell.js";
import fs from "fs-extra";

test("include-folder reads a project and its components from a local folder, fetching nothing", async () => {
    const cwd = "tests/test-cases/include-folder";
    await fs.rm(`${cwd}/.gitlab-ci-local-include-folder`, {recursive: true, force: true});
    const bashSpy = initBashSpy([]);
    const spawnSpy = initSpawnSpy(WhenStatics.all);
    const syncSpawnSpy = vi.spyOn(Shell, "syncSpawn");
    const writeStreams = new WriteStreamsMock();
    await handler({
        cwd,
        preview: true,
        stateDir: ".gitlab-ci-local-include-folder",
        includeFolder: ["group/templates=templates"],
    }, writeStreams);

    const preview = writeStreams.stdoutLines.join("\n");
    expect(preview).toContain("build-job:");
    expect(preview).toContain("shared-job:");
    expect(preview).toContain("deploy-job:");
    const commands = [...bashSpy.mock.calls, ...spawnSpy.mock.calls, ...syncSpawnSpy.mock.calls].map((call) => JSON.stringify(call[0]));
    expect(commands.filter((command) => /archive|clone|ls-remote/.test(command))).toEqual([]);
    expect(await fs.pathExists(`${cwd}/.gitlab-ci-local-include-folder/includes`)).toBe(false);
});

test("include-folder keeps reads inside the folder", async () => {
    const cwd = "tests/test-cases/include-folder";
    initSpawnSpy(WhenStatics.all);
    await expect(handler({
        cwd,
        preview: true,
        file: ".gitlab-ci-escape.yml",
        stateDir: ".gitlab-ci-local-include-folder-escape",
        includeFolder: ["group/templates=templates/more"],
    }, new WriteStreamsMock())).rejects.toThrow(/escapes the project/);
});

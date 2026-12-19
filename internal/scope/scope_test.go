package scope

import (
	"encoding/json/v2"
	"errors"
	"os"
	"path/filepath"
	"runtime"
	"testing"
)

func TestResolveFallsBackToTheGivenPathWhenItDoesNotExist(t *testing.T) {
	got := Resolve("/no/such/directory/here")
	if got != filepath.Clean("/no/such/directory/here") {
		t.Fatalf("got %q", got)
	}
}

func TestResolveCanonicalizesASymlinkedDirectory(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("symlink creation needs privileges on windows")
	}
	dir := t.TempDir()
	realDir := filepath.Join(dir, "real")
	link := filepath.Join(dir, "link")
	if err := os.Mkdir(realDir, 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(realDir, link); err != nil {
		t.Fatal(err)
	}
	want, _ := filepath.EvalSymlinks(realDir)
	if got := Resolve(link); got != want {
		t.Fatalf("got %q want %q", got, want)
	}
}

func TestAllowRefusesTheFilesystemRoot(t *testing.T) {
	s := New()
	root := "/"
	if runtime.GOOS == "windows" {
		root = `C:\`
	}
	if err := s.Allow(root); !errors.Is(err, ErrRoot) {
		t.Fatalf("got %v want ErrRoot", err)
	}
}

func TestCheckAcceptsPathsUnderAnAllowedDirectory(t *testing.T) {
	dir := t.TempDir()
	s := New()
	if err := s.Allow(dir); err != nil {
		t.Fatal(err)
	}
	if err := s.Check(filepath.Join(dir, "notes", "a.md")); err != nil {
		t.Fatalf("nested file: %v", err)
	}
	if err := s.Check(dir); err != nil {
		t.Fatalf("the directory itself: %v", err)
	}
}

func TestCheckRejectsPathsOutsideEveryAllowedDirectory(t *testing.T) {
	dir := t.TempDir()
	other := t.TempDir()
	s := New()
	if err := s.Allow(dir); err != nil {
		t.Fatal(err)
	}
	if err := s.Check(filepath.Join(other, "a.md")); !errors.Is(err, ErrNotAllowed) {
		t.Fatalf("got %v want ErrNotAllowed", err)
	}
	// 接頭辞が一致するだけの兄弟ディレクトリは拒否する
	if err := s.Check(dir + "-sibling/a.md"); !errors.Is(err, ErrNotAllowed) {
		t.Fatalf("sibling with shared prefix: got %v", err)
	}
}

func TestCheckRejectsEverythingWhenNothingIsAllowed(t *testing.T) {
	if err := New().Check("/tmp/a.md"); !errors.Is(err, ErrNotAllowed) {
		t.Fatalf("got %v", err)
	}
}

func TestResolveCanonicalizesTheExistingParentOfANewFile(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("symlink creation needs privileges on windows")
	}
	dir := t.TempDir()
	realDir := filepath.Join(dir, "real")
	link := filepath.Join(dir, "link")
	if err := os.Mkdir(realDir, 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(realDir, link); err != nil {
		t.Fatal(err)
	}
	realResolved, err := filepath.EvalSymlinks(realDir)
	if err != nil {
		t.Fatal(err)
	}
	want := filepath.Join(realResolved, "sub", "new.md")
	if got := Resolve(filepath.Join(link, "sub", "new.md")); got != want {
		t.Fatalf("got %q want %q", got, want)
	}
}

func TestCheckAcceptsANewFileInsideASymlinkedAllowedDirectory(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("symlink creation needs privileges on windows")
	}
	dir := t.TempDir()
	realDir := filepath.Join(dir, "real")
	link := filepath.Join(dir, "link")
	if err := os.Mkdir(realDir, 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(realDir, link); err != nil {
		t.Fatal(err)
	}
	s := New()
	if err := s.Allow(link); err != nil {
		t.Fatal(err)
	}
	if err := s.Check(filepath.Join(link, "new.md")); err != nil {
		t.Fatalf("save-as into the symlinked directory: %v", err)
	}
}

func TestCheckRejectsAPathThatEscapesWithDotDot(t *testing.T) {
	dir := t.TempDir()
	s := New()
	if err := s.Allow(dir); err != nil {
		t.Fatal(err)
	}
	if err := s.Check(filepath.Join(dir, "..", "escape.md")); !errors.Is(err, ErrNotAllowed) {
		t.Fatalf("got %v want ErrNotAllowed", err)
	}
}

func TestLoadStartsEmptyWhenTheFileDoesNotExist(t *testing.T) {
	path := filepath.Join(t.TempDir(), "allowed.json")
	s, err := Load(path)
	if err != nil {
		t.Fatal(err)
	}
	if err := s.Check("/tmp/a.md"); !errors.Is(err, ErrNotAllowed) {
		t.Fatalf("got %v", err)
	}
}

func TestLoadRestoresDirectoriesAllowedByAnEarlierScope(t *testing.T) {
	path := filepath.Join(t.TempDir(), "allowed.json")
	dir := t.TempDir()
	first, err := Load(path)
	if err != nil {
		t.Fatal(err)
	}
	if err := first.Allow(dir); err != nil {
		t.Fatal(err)
	}

	second, err := Load(path)
	if err != nil {
		t.Fatal(err)
	}
	if err := second.Check(filepath.Join(dir, "a.md")); err != nil {
		t.Fatalf("restored scope: %v", err)
	}
}

func TestLoadCreatesTheParentDirectoryOfTheFile(t *testing.T) {
	path := filepath.Join(t.TempDir(), "mde", "nested", "allowed.json")
	s, err := Load(path)
	if err != nil {
		t.Fatal(err)
	}
	if err := s.Allow(t.TempDir()); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(path); err != nil {
		t.Fatalf("file not written: %v", err)
	}
}

func TestLoadReturnsAnErrorAndAnEmptyScopeForACorruptFile(t *testing.T) {
	path := filepath.Join(t.TempDir(), "allowed.json")
	if err := os.WriteFile(path, []byte("{not json"), 0o600); err != nil {
		t.Fatal(err)
	}
	s, err := Load(path)
	if err == nil {
		t.Fatal("expected an error")
	}
	if s == nil {
		t.Fatal("expected a usable scope")
	}
	if err := s.Check("/tmp/a.md"); !errors.Is(err, ErrNotAllowed) {
		t.Fatalf("got %v", err)
	}
}

func TestClearForgetsEveryDirectoryAndTheFile(t *testing.T) {
	path := filepath.Join(t.TempDir(), "allowed.json")
	dir := t.TempDir()
	s, _ := Load(path)
	if err := s.Allow(dir); err != nil {
		t.Fatal(err)
	}

	if err := s.Clear(); err != nil {
		t.Fatal(err)
	}

	if err := s.Check(filepath.Join(dir, "a.md")); !errors.Is(err, ErrNotAllowed) {
		t.Fatalf("still allowed: %v", err)
	}
	if _, err := os.Stat(path); !errors.Is(err, os.ErrNotExist) {
		t.Fatalf("file still exists: %v", err)
	}
	reloaded, _ := Load(path)
	if err := reloaded.Check(filepath.Join(dir, "a.md")); !errors.Is(err, ErrNotAllowed) {
		t.Fatalf("reloaded scope still allows: %v", err)
	}
}

func TestClearOnAnInMemoryScopeJustForgets(t *testing.T) {
	dir := t.TempDir()
	s := New()
	if err := s.Allow(dir); err != nil {
		t.Fatal(err)
	}
	if err := s.Clear(); err != nil {
		t.Fatal(err)
	}
	if err := s.Check(dir); !errors.Is(err, ErrNotAllowed) {
		t.Fatalf("got %v", err)
	}
}

func TestAllowRefusesAnEmptyPath(t *testing.T) {
	s := New()
	if err := s.Allow(""); !errors.Is(err, ErrEmptyPath) {
		t.Fatalf("Allow(\"\"): %v", err)
	}
	wd, _ := os.Getwd()
	if err := s.Check(filepath.Join(wd, "x")); !errors.Is(err, ErrNotAllowed) {
		t.Fatalf("working directory was allowed: %v", err)
	}
}

func TestCheckedReturnsTheResolvedPath(t *testing.T) {
	dir := t.TempDir()
	s := New()
	if err := s.Allow(dir); err != nil {
		t.Fatal(err)
	}
	got, err := s.Checked(filepath.Join(dir, "sub", "..", "a.md"))
	if err != nil {
		t.Fatal(err)
	}
	if want := Resolve(filepath.Join(dir, "a.md")); got != want {
		t.Fatalf("Checked = %q, want %q", got, want)
	}
	if _, err := s.Checked(filepath.Join(filepath.Dir(dir), "outside.md")); !errors.Is(err, ErrNotAllowed) {
		t.Fatalf("outside path: %v", err)
	}
}

func TestCheckRejectsADanglingSymlinkThatPointsOutside(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("symlink creation needs privileges on windows")
	}
	dir := t.TempDir()
	outside := t.TempDir()
	// リンク先がまだ無いと EvalSymlinks は失敗するが、書き込みはリンクをたどって外に作る
	if err := os.Symlink(filepath.Join(outside, "new.md"), filepath.Join(dir, "file.md")); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(filepath.Join(outside, "nodir"), filepath.Join(dir, "sub")); err != nil {
		t.Fatal(err)
	}
	s := New()
	if err := s.Allow(dir); err != nil {
		t.Fatal(err)
	}
	if err := s.Check(filepath.Join(dir, "file.md")); !errors.Is(err, ErrNotAllowed) {
		t.Fatalf("dangling file link: got %v want ErrNotAllowed", err)
	}
	if err := s.Check(filepath.Join(dir, "sub", "new.md")); !errors.Is(err, ErrNotAllowed) {
		t.Fatalf("below a dangling directory link: got %v want ErrNotAllowed", err)
	}
}

func TestCheckAcceptsADanglingSymlinkThatStaysInside(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("symlink creation needs privileges on windows")
	}
	dir := t.TempDir()
	if err := os.Symlink(filepath.Join(dir, "target.md"), filepath.Join(dir, "link.md")); err != nil {
		t.Fatal(err)
	}
	s := New()
	if err := s.Allow(dir); err != nil {
		t.Fatal(err)
	}
	got, err := s.Checked(filepath.Join(dir, "link.md"))
	if err != nil {
		t.Fatalf("link to a new file inside the directory: %v", err)
	}
	if want := Resolve(filepath.Join(dir, "target.md")); got != want {
		t.Fatalf("Checked = %q, want the link target %q", got, want)
	}
}

func TestAllowFileGrantsTheFileButNotItsSiblings(t *testing.T) {
	dir := t.TempDir()
	file := filepath.Join(dir, "a.md")
	s := New()

	if err := s.AllowFile(file); err != nil {
		t.Fatal(err)
	}

	if err := s.Check(file); err != nil {
		t.Fatalf("granted file: %v", err)
	}
	if err := s.Check(filepath.Join(dir, "b.md")); !errors.Is(err, ErrNotAllowed) {
		t.Fatalf("sibling allowed: %v", err)
	}
	if err := s.Check(dir); !errors.Is(err, ErrNotAllowed) {
		t.Fatalf("directory allowed: %v", err)
	}
}

func TestAllowFileRefusesAnEmptyPath(t *testing.T) {
	if err := New().AllowFile(""); !errors.Is(err, ErrEmptyPath) {
		t.Fatalf("got %v", err)
	}
}

func TestCheckedAssetAcceptsPathsBesideAGrantedFile(t *testing.T) {
	dir := t.TempDir()
	s := New()
	if err := s.AllowFile(filepath.Join(dir, "a.md")); err != nil {
		t.Fatal(err)
	}

	for _, path := range []string{filepath.Join(dir, "a.png"), filepath.Join(dir, "img", "b.png")} {
		if _, err := s.CheckedAsset(path); err != nil {
			t.Fatalf("%s: %v", path, err)
		}
	}
	if _, err := s.CheckedAsset(filepath.Join(filepath.Dir(dir), "c.png")); !errors.Is(err, ErrNotAllowed) {
		t.Fatalf("above the file's directory: %v", err)
	}
}

func TestCheckedAssetAcceptsPathsUnderAnAllowedDirectory(t *testing.T) {
	dir := t.TempDir()
	s := New()
	if err := s.Allow(dir); err != nil {
		t.Fatal(err)
	}
	if _, err := s.CheckedAsset(filepath.Join(dir, "a.png")); err != nil {
		t.Fatal(err)
	}
}

func TestCheckedAssetDoesNotOpenTheWholeDiskForAFileInTheRoot(t *testing.T) {
	s := New()
	if err := s.AllowFile(filepath.Join(string(filepath.Separator), "mde-test-missing.md")); err != nil {
		t.Fatal(err)
	}
	if _, err := s.CheckedAsset(filepath.Join(t.TempDir(), "a.png")); !errors.Is(err, ErrNotAllowed) {
		t.Fatalf("got %v", err)
	}
}

func TestLoadRestoresFilesAllowedByAnEarlierScope(t *testing.T) {
	path := filepath.Join(t.TempDir(), "allowed.json")
	file := filepath.Join(t.TempDir(), "a.md")
	first, _ := Load(path)
	if err := first.AllowFile(file); err != nil {
		t.Fatal(err)
	}

	second, err := Load(path)
	if err != nil {
		t.Fatal(err)
	}
	if err := second.Check(file); err != nil {
		t.Fatalf("restored file: %v", err)
	}
	if err := second.Check(filepath.Join(filepath.Dir(file), "b.md")); !errors.Is(err, ErrNotAllowed) {
		t.Fatalf("sibling allowed after reload: %v", err)
	}
}

func TestLoadReadsTheOlderListOfDirectories(t *testing.T) {
	path := filepath.Join(t.TempDir(), "allowed.json")
	dir := Resolve(t.TempDir())
	data, _ := json.Marshal([]string{dir})
	if err := os.WriteFile(path, data, 0o600); err != nil {
		t.Fatal(err)
	}

	s, err := Load(path)
	if err != nil {
		t.Fatal(err)
	}
	if err := s.Check(filepath.Join(dir, "a.md")); err != nil {
		t.Fatalf("directory from the older format: %v", err)
	}
}

func TestClearForgetsGrantedFiles(t *testing.T) {
	file := filepath.Join(t.TempDir(), "a.md")
	s := New()
	if err := s.AllowFile(file); err != nil {
		t.Fatal(err)
	}
	if err := s.Clear(); err != nil {
		t.Fatal(err)
	}
	if err := s.Check(file); !errors.Is(err, ErrNotAllowed) {
		t.Fatalf("got %v", err)
	}
}

func TestNetworkShare(t *testing.T) {
	cases := map[string]string{
		`\\evil.example\share\a.png`: `\\evil.example\share`,
		`//Evil.Example/Share/a.png`: `\\evil.example\share`,
		`\\?\UNC\evil\share\a.png`:   `\\?\unc`,
		`\\host`:                     `\\host`,
		`C:\Users\me\a.png`:          "",
		`/home/me/a.png`:             "",
		`a.png`:                      "",
	}
	for path, want := range cases {
		if got := networkShare(path); got != want {
			t.Errorf("networkShare(%q) = %q, want %q", path, got, want)
		}
	}
}

// 許可していない共有のパスは、解決のためにディスクへ問い合わせる前に断る。問い合わせるだけで
// Windows は相手のホストへ接続し、資格情報を送る
func TestCheckedRefusesAnUngrantedNetworkShareBeforeResolvingIt(t *testing.T) {
	resolved := watchResolve(t)
	s := New()
	s.dirs = []string{`\\nas\docs\notes`}

	for _, check := range []func(string) (string, error){s.Checked, s.CheckedAsset} {
		if _, err := check(`\\evil.example\share\a.png`); !errors.Is(err, ErrNotAllowed) {
			t.Fatalf("got %v", err)
		}
	}
	if len(*resolved) != 0 {
		t.Fatalf("resolved %v", *resolved)
	}
}

func TestCheckedResolvesPathsOnAGrantedNetworkShare(t *testing.T) {
	resolved := watchResolve(t)
	s := New()
	s.dirs = []string{`\\nas\docs\notes`}

	_, _ = s.Checked(`\\NAS\docs\notes\a.md`)

	if len(*resolved) != 1 {
		t.Fatalf("resolved %v", *resolved)
	}
}

// watchResolve makes the scope treat paths the Windows way and records the
// paths it resolves instead of touching the disk.
func watchResolve(t *testing.T) *[]string {
	t.Helper()
	var seen []string
	oldResolve, oldShares := resolvePath, sharesAreRemote
	resolvePath = func(path string) string {
		seen = append(seen, path)
		return path
	}
	sharesAreRemote = true
	t.Cleanup(func() { resolvePath, sharesAreRemote = oldResolve, oldShares })
	return &seen
}

func TestIsRemoteIsTrueOnlyForNetworkSharesWhereTheyAreRemote(t *testing.T) {
	if IsRemote(`\\evil.example\share\a.md`) != (runtime.GOOS == "windows") {
		t.Fatal("this OS's own answer is wrong")
	}
	watchResolve(t)
	if !IsRemote(`\\evil.example\share\a.md`) {
		t.Fatal("share not remote")
	}
	if IsRemote(`C:\Users\me\a.md`) {
		t.Fatal("local path remote")
	}
}

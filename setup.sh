set -e

# the inputs:
TARGET="${TARGET:-x86/64}"
VERSION_PATH="${VERSION_PATH:-snapshots}"
FILE_HOST="${UPSTREAM_URL:-${FILE_HOST:-https://downloads.openwrt.org}}"
DOWNLOAD_FILE="${DOWNLOAD_FILE:-imagebuilder-.*x86_64.tar.[xz|zst]}"
DOWNLOAD_PATH="$VERSION_PATH/targets/$TARGET"

wget -nv "$FILE_HOST/$DOWNLOAD_PATH/sha256sums" -O sha256sums
wget -nv "$FILE_HOST/$DOWNLOAD_PATH/sha256sums.asc" -O sha256sums.asc

gpg --import ./keys/*.asc && rm -rf ./keys/
gpg --with-fingerprint --verify sha256sums.asc sha256sums

# determine archive name
file_name="$(grep "$DOWNLOAD_FILE" sha256sums | cut -d "*" -f 2)"

if [ -z "$file_name" ]; then
	echo "No file matching '$DOWNLOAD_FILE' found in sha256sums" >&2
	exit 1
fi

# download imagebuilder/sdk archive
aria2c -x 8 -s 8 -k 8M \
	--file-allocation=none \
	--disable-ipv6=true \
	--max-tries=5 --retry-wait=2 \
	--connect-timeout=15 --timeout=60 \
	--summary-interval=15 \
	"$FILE_HOST/$DOWNLOAD_PATH/$file_name"

# shrink checksum file to single desired file and verify downloaded archive
grep "$file_name" sha256sums > sha256sums_min
cat sha256sums_min
sha256sum -c sha256sums_min

# cleanup
# rm -vrf sha256sums{,_min,.asc} keys/

# tar xf "$file_name" --strip=1 --no-same-owner -C .
# rm -vrf "$file_name"

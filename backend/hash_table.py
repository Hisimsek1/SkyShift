class HashTable:
    """Map flight codes to heap positions using separate chaining."""

    def __init__(self, bucket_count=17):
        self._buckets = [[] for _ in range(bucket_count)]
        self._size = 0

    def _bucket(self, key):
        code = 0
        for char in key:
            code = (code * 31 + ord(char)) % len(self._buckets)
        return self._buckets[code]

    def __getitem__(self, key):
        for item, value in self._bucket(key):
            if item == key:
                return value
        raise KeyError(key)

    def __setitem__(self, key, value):
        bucket = self._bucket(key)
        for index, (item, _) in enumerate(bucket):
            if item == key:
                bucket[index] = (key, value)
                return
        bucket.append((key, value))
        self._size += 1
        if self._size > len(self._buckets) * 0.75:
            previous = self._buckets
            self._buckets = [[] for _ in range(len(previous) * 2 + 1)]
            for chain in previous:
                for item, position in chain:
                    self._bucket(item).append((item, position))

    def __delitem__(self, key):
        bucket = self._bucket(key)
        for index, (item, _) in enumerate(bucket):
            if item == key:
                del bucket[index]
                self._size -= 1
                return
        raise KeyError(key)

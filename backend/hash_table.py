class HashTable:
    """Map flight codes to heap positions using separate chaining."""

    def __init__(self, bucket_count=17):
        self._buckets = [[] for _ in range(bucket_count)]
        self._size = 0

    def _bucket_index(self, key, steps=None):
        code = 0
        for char in key:
            previous = code
            code = (code * 31 + ord(char)) % len(self._buckets)
            if steps is not None:
                steps.append({"action": "hash", "char": char, "previous": previous,
                              "unicode": ord(char), "bucket": code})
        return code

    def _bucket(self, key):
        return self._buckets[self._bucket_index(key)]

    def _lookup(self, key, bucket, steps=None):
        for index, (item, value) in enumerate(bucket):
            if steps is not None:
                steps.append({"action": "compare", "index": index, "key": item, "match": item == key})
            if item == key:
                return value
        raise KeyError(key)

    def __getitem__(self, key):
        return self._lookup(key, self._bucket(key))

    def inspect(self, key, describe):
        steps = []
        bucket_index = self._bucket_index(key, steps)
        result = None
        if key:
            steps.append({"action": "bucket", "bucket": bucket_index})
            try:
                result = describe(self._lookup(key, self._buckets[bucket_index], steps))
            except KeyError:
                steps.append({"action": "missing"})
            else:
                steps.append({"action": "found"})
        return {
            "buckets": [[{"key": item, "value": describe(value)} for item, value in bucket]
                        for bucket in self._buckets],
            "query": key, "bucket": bucket_index, "steps": steps, "result": result,
        }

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
